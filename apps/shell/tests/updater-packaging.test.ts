import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
function loadConfig(missingHelper = false) {
  const module = { exports: {} as ReturnType<typeof require> }
  runInNewContext(readFileSync(resolve(import.meta.dirname, '../electron-builder.cjs'), 'utf8'), {
    module,
    __dirname: resolve(import.meta.dirname, '..'),
    process: { platform: 'linux', arch: 'x64', env: {} },
    require: (id: string) =>
      id === 'node:fs'
        ? {
            ...require(id),
            existsSync: (path: string) =>
              !(missingHelper && path.endsWith('/tools/hermesoffice-update.mjs')),
          }
        : require(id),
  })
  return module.exports
}

describe('bundled update helper', () => {
  it('ships the helper outside asar where Electron can execute it as Node', () => {
    expect(loadConfig().extraResources).toContainEqual({
      from: '../../tools/hermesoffice-update.mjs',
      to: 'tools/hermesoffice-update.mjs',
    })
  })
  it('fails packaging when the helper source is absent', () => {
    expect(() => loadConfig(true)).toThrow('tools/hermesoffice-update.mjs')
  })
})
