import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { app, Notification, shell } from 'electron'
import type { BrowserWindow } from 'electron'
import type { UpdateUiState } from '../shared/update-api'
import { safeExternalUrl } from '@hermesoffice/electron-utils'
import { closeUpdateWindow, pushUpdateState, showUpdateWindow } from './update-window'
import { initialState, showManualCheckFailed, showManualCheckUpToDate } from './updater'

/**
 * GitHub-main updater — the Hermes Office counterpart of the Hermes Desktop
 * updater (apps/desktop/electron/main.ts checkUpdates/applyUpdates).
 *
 * The Hermes Desktop checks how far the local checkout is behind origin/main
 * and applies by running `hermes update` (git pull) + rebuild + bundle swap.
 * HermesOffice does the same without a shipped feed: the app compares the
 * commit it was built from (build-info.json, baked at build time) against the
 * head of origin/main via `git ls-remote` (git protocol — no API token, no
 * rate limit), and applies by handing off to tools/hermesoffice-update.mjs,
 * which clones/fetches main, rebuilds (dist:mac), swaps /Applications and
 * relaunches. Full-package policy, same as the CDN updater.
 *
 * Apply paths, in preference order:
 *   1. Binary — when the update targets a GitHub release (a ho-v* tag or the
 *      rolling ho-nightly tag) and this is macOS arm64, `stage-binary`
 *      downloads the prebuilt zip. No toolchain needed; this is what end
 *      users get. ho-nightly is force-moved by main-build.yml on every push
 *      to main, so every main build shows up as an update offer.
 *   2. Source rebuild — HERMESOFFICE_ENABLE_SOURCE_UPDATE=1 opt-in (dev
 *      machines): clone + npm ci + dist:mac + swap. Fallback for
 *      non-arm64 platforms and the tagless legacy "main moved" offer.
 *   3. Manual — anything else lands on the 'manual' phase, which points at
 *      the releases page.
 *
 * Checks themselves (git ls-remote) are cheap and always on for packaged
 * builds without a CDN feed; only the source *rebuild* stays opt-in.
 */

const REPO_URL = 'https://github.com/criptogus/HermesOffice.git'
const FIRST_CHECK_DELAY_MS = 15_000
const RECHECK_INTERVAL_MS = 4 * 60 * 60 * 1000
// dirs where npm commonly lives outside the minimal LaunchServices PATH
const EXTRA_PATH_DIRS = [
  join(homedir(), '.local', 'bin'),
  join(homedir(), '.cargo', 'bin'),
  join(homedir(), '.hermes', 'node', 'bin'),
  join(homedir(), '.homebrew', 'bin'),
  '/opt/homebrew/bin',
  '/usr/local/bin',
]

let started = false
let dismissedCommit: string | null = null
let lastNotifiedCommit: string | null = null

/** the ho-v* release the open update window targets (null = tagless main
 * build, source-rebuild only); set by checkForUpdate before showing */
let pendingRelease: { name: string; label: string; commit: string } | null = null
/** git ref the pending update builds from ('main' or the ho-v tag name) */
let pendingTargetRef = 'main'
let quitHandlerRegistered = false
let queuedCommit: string | null = null

/** outcome of a check, for manual-check user feedback */
export type MainUpdateCheckOutcome = 'shown' | 'latest' | 'offline'

function log(...args: unknown[]): void {
  console.log('[main-updater]', ...args)
}

/** Source checkout used only by the explicitly enabled source build path. */
function sourceDir(): string {
  if (process.env.HERMESOFFICE_SOURCE_DIR) return process.env.HERMESOFFICE_SOURCE_DIR
  return join(homedir(), 'Library/Application Support/HermesOffice/update-src')
}

function helperScript(): string {
  // Packaged apps must use their matching helper, never a stale user checkout.
  // Keep it outside asar so ELECTRON_RUN_AS_NODE can execute it directly.
  if (app.isPackaged) return join(process.resourcesPath, 'tools', 'hermesoffice-update.mjs')
  return join(sourceDir(), 'tools', 'hermesoffice-update.mjs')
}

/** commit the installed app was built from, or null if unknown */
function builtCommit(): string | null {
  try {
    const p = join(process.resourcesPath, 'build-info.json')
    if (!existsSync(p)) return null
    const info = JSON.parse(readFileSync(p, 'utf8'))
    return typeof info.commit === 'string' && info.commit ? info.commit : null
  } catch {
    return null
  }
}

/** A locally patched build may already include the currently published nightly. */
function updateBaseCommit(): string | null {
  try {
    const info = JSON.parse(readFileSync(join(process.resourcesPath, 'build-info.json'), 'utf8'))
    return typeof info.updateBaseCommit === 'string' && /^[a-f0-9]{40}$/.test(info.updateBaseCommit)
      ? info.updateBaseCommit
      : null
  } catch {
    return null
  }
}

/** SemVer the installed app was built from (build-info.json version field) */
function builtVersion(): string | null {
  try {
    const p = join(process.resourcesPath, 'build-info.json')
    if (!existsSync(p)) return null
    const info = JSON.parse(readFileSync(p, 'utf8'))
    return typeof info.version === 'string' && info.version ? info.version : null
  } catch {
    return null
  }
}

/** "0.6.0-3-g714bc4f" → "0.6.0"; "0.6.0" → "0.6.0"; "714bc4f" → null */
function releaseBase(v: string): string | null {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(v)
  return m ? `${m[1]}.${m[2]}.${m[3]}` : null
}

/** -1 | 0 | 1 — compare major.minor.patch strings */
function cmpRelease(a: string, b: string): number {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1
  }
  return 0
}

/** head of origin/main via the git protocol — no API token, no rate limit */
function fetchMainCommit(): Promise<string | null> {
  return new Promise((resolve) => {
    const child = spawn('git', ['ls-remote', REPO_URL, 'refs/heads/main'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let out = ''
    child.stdout.on('data', (d: Buffer) => (out += d.toString()))
    child.on('error', (err) => {
      log('git ls-remote spawn error:', err.message)
      resolve(null)
    })
    child.on('close', (code) => {
      if (code !== 0) {
        log('git ls-remote failed with', code)
        resolve(null)
        return
      }
      const sha = out.trim().split(/\s+/)[0]
      resolve(sha || null)
    })
  })
}

/** newest ho-v* release tag on origin (name + SemVer label + its commit), or null */
function fetchLatestForkTag(): Promise<{ name: string; label: string; commit: string } | null> {
  return new Promise((resolve) => {
    const child = spawn('git', ['ls-remote', '--tags', REPO_URL], {
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let out = ''
    child.stdout.on('data', (d: Buffer) => (out += d.toString()))
    child.on('error', () => resolve(null))
    child.on('close', (code) => {
      if (code !== 0) {
        log('git ls-remote --tags failed with', code)
        resolve(null)
        return
      }
      let best: { v: number[]; label: string; commit: string } | null = null
      for (const line of out.split('\n')) {
        const m = /^([0-9a-f]{40})\trefs\/tags\/ho-v(\d+)\.(\d+)\.(\d+)$/.exec(line.trim())
        if (!m) continue
        const v = [Number(m[2]), Number(m[3]), Number(m[4])]
        const newer =
          !best ||
          v[0] > best.v[0] ||
          (v[0] === best.v[0] && (v[1] > best.v[1] || (v[1] === best.v[1] && v[2] > best.v[2])))
        if (newer) best = { v, label: `${m[2]}.${m[3]}.${m[4]}`, commit: m[1] }
      }
      resolve(best ? { name: `ho-v${best.label}`, label: best.label, commit: best.commit } : null)
    })
  })
}

/** Commit the rolling `ho-nightly` tag points at — the CI main-build release
 * (main-build.yml force-moves it on every push to main). Annotated tags come
 * back as a tag object plus a `^{}` deref line; prefer the deref. */
function fetchNightlyCommit(): Promise<string | null> {
  return new Promise((resolve) => {
    const child = spawn('git', ['ls-remote', REPO_URL, 'refs/tags/ho-nightly*'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let out = ''
    child.stdout.on('data', (d: Buffer) => (out += d.toString()))
    child.on('error', () => resolve(null))
    child.on('close', (code) => {
      if (code !== 0) {
        log('git ls-remote ho-nightly failed with', code)
        resolve(null)
        return
      }
      let commit: string | null = null
      for (const line of out.split('\n')) {
        const m = /^([0-9a-f]{40})\trefs\/tags\/ho-nightly(\^\{\})?$/.exec(line.trim())
        if (m) commit = m[1] // last match wins: the ^{} deref line sorts after
      }
      resolve(commit)
    })
  })
}

function spawnHelper(
  args: string[],
  onProgress: (pct: number, stage: string | null) => void,
  envOverrides: Record<string, string> = {},
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [helperScript(), ...args], {
      env: {
        ...process.env,
        // packaged Electron: execPath is the HermesOffice binary — this flag
        // makes it run the helper as a plain Node process (no GUI, no lock)
        ELECTRON_RUN_AS_NODE: '1',
        HERMESOFFICE_SOURCE_DIR: sourceDir(),
        HERMESOFFICE_REPO: REPO_URL,
        // LaunchServices gives apps a minimal PATH (/usr/bin:/bin:...); npm
        // commonly lives in ~/.hermes/node/bin, homebrew or nvm dirs. Without
        // them the helper's `npm ci` dies with "command not found" and the UI
        // reports a bogus "check your network" error.
        PATH: [process.env.PATH, ...EXTRA_PATH_DIRS].filter(Boolean).join(':'),
        ...envOverrides,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let buf = ''
    const onLine = (line: string): void => {
      const progress = /^PROGRESS (\d+)$/.exec(line)
      if (progress) {
        onProgress(Number(progress[1]), null)
        return
      }
      const stage = /^STAGE (.+)$/.exec(line)
      if (stage) onProgress(Number((buf.match(/PROGRESS (\d+)/) ?? [0, 0])[1]), stage[1])
    }
    const read = (d: Buffer): void => {
      buf += d.toString()
      const lines = buf.split('\n')
      buf = lines.pop() ?? ''
      for (const line of lines) {
        const t = line.trim()
        if (t) onLine(t)
      }
    }
    child.stdout.on('data', read)
    child.stderr.on('data', (d: Buffer) => log('helper stderr:', d.toString().trim()))
    child.on('error', reject)
    child.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(`helper ${args[0]} failed (${code})`)),
    )
  })
}

async function ensureSource(): Promise<void> {
  if (existsSync(join(sourceDir(), '.git'))) return
  await new Promise<void>((resolve, reject) => {
    // Full working tree — NEVER --no-checkout. The helper script
    // (tools/hermesoffice-update.mjs) lives inside the checkout and is spawned
    // right after this clone; with an empty checkout the spawn fails with
    // ENOENT and the UI reports a bogus "download failed, check your network".
    const child = spawn('git', ['clone', '--filter=blob:none', REPO_URL, sourceDir()], {
      stdio: ['ignore', 'ignore', 'pipe'],
    })
    child.stderr.on('data', (d: Buffer) => log('clone:', d.toString().trim()))
    child.on('error', reject)
    child.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(`git clone failed (${code})`)),
    )
  })
}

async function checkForUpdate(
  getWindow: () => BrowserWindow | null,
): Promise<MainUpdateCheckOutcome> {
  const built = builtCommit()
  if (!built) {
    log('no build-info.json in bundle — update check skipped')
    return 'offline'
  }
  const builtVer = builtVersion() ?? `build ${built.slice(0, 7)}`
  const main = await fetchMainCommit()
  if (!main) {
    log('could not reach origin/main — network offline?')
    return 'offline'
  }
  // Release-train first: a stable ho-v* tag newer than the installed build's
  // release base wins. Otherwise the rolling ho-nightly tag (rebuilt on every
  // main push by main-build.yml) offers the latest main build whenever its
  // commit differs from the installed one. The legacy "main moved" source
  // offer only survives for opted-in builds with no nightly tag at all.
  const tag = await fetchLatestForkTag()
  const sourceOptIn = process.env.HERMESOFFICE_ENABLE_SOURCE_UPDATE === '1'
  let offer: {
    newVersion: string
    targetRef: string
    updateKey: string
    release: { name: string; label: string; commit: string } | null
  } | null = null
  if (tag) {
    const base = releaseBase(builtVer)
    if (base === null || cmpRelease(tag.label, base) > 0) {
      offer = {
        newVersion: tag.label,
        targetRef: tag.name,
        updateKey: tag.commit,
        release: { name: tag.name, label: tag.label, commit: tag.commit },
      }
    }
  }
  if (!offer) {
    const nightly = await fetchNightlyCommit()
    if (nightly && nightly !== built && nightly !== updateBaseCommit()) {
      offer = {
        newVersion: `main ${nightly.slice(0, 7)}`,
        targetRef: 'ho-nightly',
        updateKey: nightly,
        release: { name: 'ho-nightly', label: 'nightly', commit: nightly },
      }
    }
  }
  if (!offer && !tag && sourceOptIn && main !== built && main !== updateBaseCommit()) {
    offer = {
      newVersion: `build ${main.slice(0, 7)}`,
      targetRef: 'main',
      updateKey: main,
      release: null,
    }
  }
  if (!offer) {
    log('up to date (', builtVer, ')')
    return 'latest'
  }
  const { newVersion, targetRef, updateKey } = offer
  if (updateKey === dismissedCommit) return 'latest'
  log('update available:', builtVer, '→', newVersion, `(target ${targetRef})`)
  if (queuedCommit !== updateKey) queuedCommit = null
  pendingRelease = offer.release
  pendingTargetRef = targetRef

  // Attention in background: dock badge + bounce + system notification,
  // once per update SHA (the modal window alone goes unnoticed when the
  // shell is not frontmost).
  if (updateKey !== lastNotifiedCommit) {
    lastNotifiedCommit = updateKey
    app.dock?.setBadge('1')
    app.dock?.bounce('informational')
    if (Notification.isSupported()) {
      new Notification({
        title: 'HermesOffice update available',
        body: `${builtVer} → ${newVersion}`,
      }).show()
    }
  }

  const actions = {
    onDownload: () => {
      queuedCommit = null
      app.dock?.setBadge('')
      void (async () => {
        pushUpdateState({ phase: 'downloading', percent: 0 })
        try {
          // Preferred path: the prebuilt arm64 zip on the ho-v* GitHub
          // release — works on any Mac, no dev toolchain required.
          const binaryOk =
            pendingRelease !== null && process.platform === 'darwin' && process.arch === 'arm64'
          if (pendingRelease && binaryOk) {
            await spawnHelper(['stage-binary', pendingRelease.name, pendingRelease.label], (pct) =>
              pushUpdateState({ phase: 'downloading', percent: pct }),
            )
          } else if (process.env.HERMESOFFICE_ENABLE_SOURCE_UPDATE === '1') {
            await ensureSource()
            await spawnHelper(
              ['prepare'],
              (pct) => pushUpdateState({ phase: 'downloading', percent: pct }),
              { HERMESOFFICE_TARGET_REF: pendingTargetRef },
            )
            await spawnHelper(['build'], (pct) =>
              pushUpdateState({ phase: 'downloading', percent: pct }),
            )
          } else {
            // no installable artifact for this platform/release — guide the
            // user to the releases page instead of failing mid-download
            pushUpdateState({ phase: 'manual' })
            return
          }
          pushUpdateState({ phase: 'downloaded', percent: 100 })
        } catch (err) {
          log('download/build failed:', (err as Error).message)
          pushUpdateState({ phase: 'error' })
        }
      })()
    },
    onInstall: () => {
      app.dock?.setBadge('')
      closeUpdateWindow()
      // Save confirmations may take arbitrarily long. Start the helper only
      // after they succeed, otherwise its quit deadline could expire first.
      // Cancelling Quit keeps the staged update pending for the next safe quit.
      queuedCommit = updateKey
      if (!quitHandlerRegistered) {
        quitHandlerRegistered = true
        app.once('will-quit', () => {
          if (!queuedCommit) return
          const child = spawn(process.execPath, [helperScript(), 'install'], {
            env: {
              ...process.env,
              ELECTRON_RUN_AS_NODE: '1',
              HERMESOFFICE_SOURCE_DIR: sourceDir(),
              HERMESOFFICE_REPO: REPO_URL,
              PATH: [process.env.PATH, ...EXTRA_PATH_DIRS].filter(Boolean).join(':'),
            },
            detached: true,
            stdio: 'ignore',
          })
          child.unref()
        })
      }
      setImmediate(() => app.quit())
    },
    onLater: () => {
      queuedCommit = null
      app.dock?.setBadge('')
      // updateKey is the tag commit on the release train, not main's head —
      // dismissing by `main` would never match and the prompt would return
      dismissedCommit = pendingRelease?.commit ?? main
      closeUpdateWindow()
    },
    onOpenDownload: () => {
      app.dock?.setBadge('')
      const target = safeExternalUrl(REPO_URL.replace(/\.git$/, '') + '/releases')
      if (target) {
        void shell.openExternal(target).catch(() => {
          // no browser handler available; nothing actionable for the user here
        })
      }
    },
  }

  showUpdateWindow(getWindow(), initialState(newVersion), actions)
  return 'shown'
}

/** Manual checks answer every outcome: update window, "up to date", or
 * "check failed" — never silent. */
export async function checkMainUpdatesNow(getWindow: () => BrowserWindow | null): Promise<void> {
  if (!app.isPackaged) return
  if (process.platform !== 'win32' && process.platform !== 'darwin') return
  dismissedCommit = null
  const outcome = await checkForUpdate(getWindow)
  if (outcome === 'latest') await showManualCheckUpToDate()
  else if (outcome === 'offline') await showManualCheckFailed()
}

export function initMainUpdater(getWindow: () => BrowserWindow | null): void {
  if (started) return
  started = true
  if (!app.isPackaged) return
  if (process.platform !== 'win32' && process.platform !== 'darwin') return
  // CDN feed baked in? electron-updater (updater.ts) owns updates.
  if (existsSync(join(process.resourcesPath, 'app-update.yml'))) {
    log('app-update.yml present — CDN updater active, main-updater idle')
    return
  }

  const check = (): void => {
    void checkForUpdate(getWindow)
  }
  setTimeout(check, FIRST_CHECK_DELAY_MS)
  setInterval(check, RECHECK_INTERVAL_MS)

  // Re-surface a pending update when the user comes back to the app — the
  // first check can fire while the shell is in the background, where a modal
  // window goes completely unnoticed. Rate-limited: the check is a git
  // ls-remote round-trip, no need for one per focus.
  let lastFocusCheck = 0
  app.on('browser-window-focus', () => {
    if (Date.now() - lastFocusCheck < 60_000) return
    lastFocusCheck = Date.now()
    check()
  })
}

/** for UpdateUiState typing parity with updater.ts */
export type { UpdateUiState }
