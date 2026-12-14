<div align="center">

<img src="docs/assets/readme/hermes-office.svg" width="100%" alt="HermesOffice — Your files. Your AI. One office suite.">

**[Download for Mac](#download) · [Watch the demo](https://www.youtube.com/watch?v=B2pLdMX95v4) · [Run the test](#try-the-docx-engine) · [Build locally](#development) · [Contribute](CONTRIBUTING.md) · [Tiếng Việt](docs/i18n/README.vi.md)**

[![CI](https://github.com/criptogus/HermesOffice/actions/workflows/ci.yml/badge.svg)](https://github.com/criptogus/HermesOffice/actions/workflows/ci.yml)
[![Nightly build](https://github.com/criptogus/HermesOffice/actions/workflows/main-build.yml/badge.svg)](https://github.com/criptogus/HermesOffice/actions/workflows/main-build.yml)
[![Latest release](https://img.shields.io/github/v/release/criptogus/HermesOffice)](https://github.com/criptogus/HermesOffice/releases/latest)
[![License: Apache-2.0](https://img.shields.io/github/license/criptogus/HermesOffice)](LICENSE)
[![Downloads](https://img.shields.io/github/downloads/criptogus/HermesOffice/total)](https://github.com/criptogus/HermesOffice/releases)

</div>

**HermesOffice is an open-source AI office suite.** Edit Word documents, spreadsheets, slides, PDFs and Markdown locally. Ask AI to rewrite a paragraph, review the diff in Docs and save back to the original format.

Use your own API key, sign in with Genspark or point the [AI provider](packages/ai-provider) at a local OpenAI-compatible server. [How data is handled](#faq) · [License and exceptions](#license)

## Download

### Stable

**[Download the DMG for Apple Silicon](https://github.com/criptogus/HermesOffice/releases/latest/download/HermesOffice-arm64.dmg)** · [ZIP](https://github.com/criptogus/HermesOffice/releases/latest/download/HermesOffice-arm64-mac.zip) · [Checksums](https://github.com/criptogus/HermesOffice/releases/latest/download/SHA256SUMS.txt) · [All releases](https://github.com/criptogus/HermesOffice/releases)

Requires macOS 11 or later. These builds are **ad-hoc signed and not notarized**. On first launch, macOS may require confirmation under **System Settings → Privacy & Security**.

**Windows and Linux** · [Build from source](#development) for Windows 10+ (x64) or Linux (x86_64, glibc 2.34+). The AppImage requires FUSE 2.

The links above track the latest stable release. For development builds, use the nightly channel below.

<details>
<summary><strong>Nightly builds and automatic updates</strong></summary>

### Nightly — built on every push to `main`

**[⬇ HermesOffice-nightly-arm64-mac.zip](https://github.com/criptogus/HermesOffice/releases/download/ho-nightly/HermesOffice-nightly-arm64-mac.zip)**

The nightly channel ships the latest `main` as a rolling prerelease, built
automatically on every push. Installed apps detect it on their own: the app
checks for updates shortly after launch, every 4 hours and when the window
regains focus, then offers **Update Now** — which downloads the build,
verifies it and swaps it into place without a reinstall. Stable `ho-v*`
releases always take priority over the nightly.

</details>

<details>
<summary><strong>Install a locally built Linux package</strong></summary>

### Installing on Linux

The deb installs with apt — it pulls in the dependencies and adds HermesOffice
to the applications menu:

```bash
sudo apt install ./hermesoffice_<version>_amd64.deb
```

On Fedora / RHEL-family / openSUSE, install the rpm instead:

```bash
sudo dnf install ./hermesoffice-<version>.x86_64.rpm     # Fedora / RHEL family
sudo zypper install ./hermesoffice-<version>.x86_64.rpm  # openSUSE
```

The AppImage instead runs in place: install the FUSE 2 runtime
(`sudo apt install libfuse2`; on Ubuntu 24.04 the package is `libfuse2t64`),
make the file executable, then run it:

```bash
chmod +x HermesOffice-<version>.AppImage
./HermesOffice-<version>.AppImage
```

</details>

## Try the DOCX engine

**Change one paragraph. How much of the file should change?**

A DOCX is a ZIP archive. For a simple text edit, HermesOffice can replace a single paragraph inside `word/document.xml` and keep the surrounding XML intact. Here’s an illustrative edit.

```diff
  <w:p><w:r><w:t>Release notes</w:t></w:r></w:p>
- <w:p><w:r><w:t>We plan to ship on Friday.</w:t></w:r></w:p>
+ <w:p><w:r><w:t>We ship Friday.</w:t></w:r></w:p>
  <w:p><w:r><w:t>Migration guide</w:t></w:r></w:p>
```

Run the [round-trip tests](packages/docx-engine/tests/roundtrip.test.ts) with Node.js 22.12+ and npm 10+. No model key or desktop session required.

```bash
git clone https://github.com/criptogus/HermesOffice.git
cd HermesOffice
npm ci
npm test -w @hermesoffice/docx-engine -- tests/roundtrip.test.ts
```

<details>
<summary><strong>What does the test actually prove?</strong></summary>

The test creates a document in memory. Saving without edits returns the original bytes. After replacing one paragraph, the test compares the contents of every other ZIP entry byte for byte and checks that each untouched block’s XML is still present.

The fixture covers a specific edit. Adding a hyperlink, for example, can also change the relationships file. [Read the save implementation](packages/docx-engine/src/patch.ts).

</details>

To open the Docs editor from the same checkout, run `npm run dev:docs`.

## Screenshots

| Docs — AI editing                           | Sheets — AI assistant                           | Slides — AI generation                          |
| ------------------------------------------- | ----------------------------------------------- | ----------------------------------------------- |
| ![Docs AI](docs/assets/readme/docs-ai.webp) | ![Sheets AI](docs/assets/readme/sheets-ai.webp) | ![Slides AI](docs/assets/readme/slides-ai.webp) |

| PDF — real text editing                       | HTML — AI restyle                           | Markdown — AI panel                                 |
| --------------------------------------------- | ------------------------------------------- | --------------------------------------------------- |
| ![PDF edit](docs/assets/readme/pdf-edit.webp) | ![HTML AI](docs/assets/readme/html-ai.webp) | ![Markdown AI](docs/assets/readme/markdown-ai.webp) |

## Features

- **Review AI edits.** Inspect snapshots and diffs in Docs. Work with an agent that can read the current workbook, slide deck or PDF.
- **Edit PDFs in place.** Change text and images in the page content stream, or convert a PDF to Word, Excel or PowerPoint locally. Scanned pages use system OCR on macOS and Windows.
- **Work in native formats.** Edit DOCX, XLSX and PPTX files, or export Markdown to Word locally without Pandoc.
- **Choose your model.** Use Claude, OpenAI, Gemini, DeepSeek, Qwen and other providers. Genspark also offers search, media analysis and image generation.

## Apps

<details>
<summary><strong>Explore the editors, desktop shell and AI integrations</strong></summary>

| App             | Product                   | What it is                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/docs`     | **HermesOffice Docs**     | `.docx` word processor. Byte-preserving round trip: only dirty paragraphs are regenerated (paragraph patch), everything else in the original file is kept byte-for-byte, so opening and saving never breaks layout in Word. Paginated view whose line metrics reproduce the original document's layout, tracked changes, comments, styles, equations, ink.                                                                                                                                                                                                                                                                                                                                                                               |
| `apps/sheets`   | **HermesOffice Sheets**   | `.xlsx` spreadsheet. UI built on the open-source [Univer](https://github.com/dream-num/univer) core (Apache-2.0) with a large layer of in-house extensions; `.xlsx` import/export runs through an in-house Rust sidecar (calamine + IronCalc), charts are rendered in-house (Konva), plus pivot tables, slicers, conditional formatting, and formula tracing.                                                                                                                                                                                                                                                                                                                                                                            |
| `apps/slides`   | **HermesOffice Slides**   | `.pptx` presentations. In-house `.pptx` parse/render/edit engine with masters, charts, cropping, ink, and text shaping (HarfBuzz metrics).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `apps/pdf`      | **HermesOffice PDF**      | `.pdf` viewer/editor on [pdf.js](https://github.com/mozilla/pdf.js) (Apache-2.0) + [pdf-lib](https://github.com/Hopding/pdf-lib) (MIT): annotations, forms, outlines, stamps, signatures, page operations, and printing support. True text editing — paragraph selection with in-block reflow, alignment restoration, original-font preservation — and content-stream image insert/edit, all rewriting page content streams through [PDFium](https://pdfium.googlesource.com/pdfium/) wasm (BSD-3-Clause) with subset-embedded fonts — no cover-up annotations. Converts PDFs into editable Word, PowerPoint, and Excel files fully locally (`packages/pdf2docx`), with OCR support for scanned pages (system OCR on macOS and Windows). |
| `apps/markdown` | **HermesOffice Markdown** | `.md` / `.markdown` editor: Tiptap block editor over plain Markdown files — headings, lists, tables, images, code blocks — saved back as plain Markdown, hosted in shell tabs.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `apps/shell`    | **HermesOffice**          | The suite shell: home screen, tabbed hosting of the five editors, light/dark/system theme, auto-update.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

Every app embeds the same AI panel: block-granular AI editing with version
snapshots and diffs in docs, a tool-calling agent over workbook/slide/PDF
state in the others.

The whole suite ships light / dark / system UI themes built on shared design
tokens (`packages/ui`), with a CI guard that keeps chrome colors on the token
system. Document surfaces stay light in dark mode — Word-style dark chrome
around white paper — so files render and export identically in both themes.

**AI backends — Genspark sign-in or bring your own key.** By default the
apps sign in to a Genspark account through a device-code flow — no model API
key to enter — and model calls route through the Genspark proxy (Claude,
GPT, and Gemini families). Or bring your own key (BYOK) in the AI settings:
Claude, OpenAI, Gemini, DeepSeek, Kimi, GLM, Qwen, Doubao, MiniMax, Grok,
Mistral, and OpenRouter are built in, plus a custom provider slot for any
OpenAI-compatible endpoint (base URL + key), local servers included. A
Genspark account also unlocks the Genspark ("gsk") tool endpoints the agents
build on — web and image search, image generation and editing,
image/audio/video analysis, and audio transcription — all reachable through
`packages/ai-search` for anyone extending the agent layer.

</details>

## Engine packages

Pick a starting point in the source tree.

- **AI agents** · [Agent loop and skills](packages/agent-core) · [Model streaming](packages/ai-provider) · [Search tools](packages/ai-search)
- **Documents** · [DOCX parser and writer](packages/docx-engine) · [PDF conversion](packages/pdf2docx) · [Attachment extraction](packages/file-parse)
- **Presentations** · [PPTX model](packages/pptx-engine) · [Slide rendering](packages/pptx-render)
- **Desktop** · [Shell](apps/shell) · [UI kit](packages/ui) · [Translations](packages/i18n) · [Recent files](packages/project-store) · [Electron helpers](packages/electron-utils)

## Development

The desktop apps use TypeScript, Electron and React. [Clone the repository](#try-the-docx-engine) and work from its root with Node.js 22.12+ and npm 10+. Install Rust and Cargo for Sheets. Run each command separately.

```bash
npm ci
npm run fixtures     # generate test .docx fixtures
npm test             # engine + app unit tests (docs/sheets/slides need no display)
npm run typecheck    # tsc --noEmit across every workspace
npm run dev          # all five editors + shell against Vite dev servers
npm run dev:docs     # a single app (same pattern works per workspace)
npm run dist:mac     # package macOS dmg (regenerates third-party notices)
npm run dist:win     # package Windows nsis installer
npm run dist:linux   # package Linux AppImage + deb + rpm
```

The sheets app additionally needs a Rust toolchain for its xlsx sidecar
(`cargo` on PATH); `npm run build -w @hermesoffice/sheets` compiles it
automatically.

Local UI/e2e driver scripts (Playwright + Electron, for local acceptance, not
committed by default) live in [`scripts/drivers/`](scripts/drivers/README.md).

## Architecture notes (docx round trip)

1. **Open** · Archive the original document by hash. The [parser](packages/docx-engine/src/parse.ts) maps top-level XML elements to blocks with an original XML slice and a `docxIndex`.
2. **Edit** · The Tiptap editor tracks blocks changed by a person or an agent.
3. **Save** · The [writer](packages/docx-engine/src/patch.ts) generates the changed fragments and splices them into the document. [ZIP splicing](packages/docx-engine/src/zip-splice.ts) lets the engine copy lazy media without recompressing it.

## FAQ

**Is HermesOffice free?**
Yes. HermesOffice is free and open-source under the Apache-2.0 license — no
trial, no paid tier for the apps themselves.

**Can HermesOffice open Microsoft Word, Excel, and PowerPoint files?**
Yes. HermesOffice opens and saves native `.docx`, `.xlsx`, and `.pptx` files.
The [DOCX round-trip test](#try-the-docx-engine) shows how a paragraph edit preserves untouched content.

**Does HermesOffice work offline?**
Opening, editing and saving files works locally. Cloud AI features send requests to the configured service. You can also configure a local OpenAI-compatible endpoint.

**Can HermesOffice edit PDF files?**
Yes — real PDF text and image editing that rewrites the page content stream
with the original fonts preserved, not cover-up annotations.

**Can HermesOffice convert PDF to Word, Excel, or PowerPoint?**
Yes — HermesOffice converts PDFs into editable `.docx`, `.xlsx`, and `.pptx`
files entirely on-device: PDFium character-level extraction plus
geometry-based layout analysis, no cloud service, no upload. Scanned pages are
covered too — on macOS and Windows the system OCR reads them, so they convert
to editable text rather than a page image.

**Can I use my own AI model or API key?**
Yes. Besides the keyless Genspark sign-in, HermesOffice supports bring your own
key (BYOK) for Claude, OpenAI, Gemini, DeepSeek, Kimi, GLM, Qwen, Doubao,
MiniMax, Grok, Mistral, and OpenRouter, plus any OpenAI-compatible endpoint
— including local model servers.

**Does HermesOffice collect any data?**
Official packaged builds with analytics metadata send limited usage analytics by default, and you can
disable reporting at any time under Settings → General. Analytics never sends
document content, file names, file paths, account identity, or email addresses.
See [HermesOffice Privacy](PRIVACY.md) for the complete event and data disclosures.

## Security

See [SECURITY.md](SECURITY.md) for the process security posture (renderer
sandboxing, IPC validation, external-link gating) and the threat models for
AI-generated content.

## Acknowledgements

HermesOffice would not be possible without these open-source projects:

- [Electron](https://www.electronjs.org/) — the desktop runtime for every app.
- [Univer](https://github.com/dream-num/univer) (Apache-2.0) — the spreadsheet
  UI core that Sheets extends.
- [PDFium](https://pdfium.googlesource.com/pdfium/) (BSD-3-Clause, bundled via
  [@embedpdf/pdfium](https://github.com/embedpdf/embed-pdf-viewer)) — the
  content-stream engine behind true PDF text and image editing.
- [pdf.js](https://github.com/mozilla/pdf.js) (Apache-2.0) and
  [pdf-lib](https://github.com/Hopding/pdf-lib) (MIT) — PDF rendering and
  document assembly.
- [Tiptap](https://tiptap.dev/) / [ProseMirror](https://prosemirror.net/) —
  the block editors in Docs and Markdown.
- [Konva](https://konvajs.org/) — canvas rendering for Slides and Sheets
  charts.
- [HarfBuzz](https://github.com/harfbuzz/harfbuzz) (wasm) — text-shaping
  metrics for complex scripts.
- [calamine](https://github.com/tafia/calamine) and
  [IronCalc](https://github.com/ironcalc/IronCalc) — the read and calc layers
  of the Rust xlsx sidecar.
- Liberation, Carlito, Caladea, and Noto CJK fonts (OFL/Apache-2.0) — bundled
  document fonts.

## Third-party notices

`npm run notices` regenerates the bundled third-party license summary
(`tools/gen-third-party-notices.mjs`); all runtime dependencies are
MIT/Apache-2.0/BSD-3-Clause/OFL, and the bundled fonts (Liberation, Carlito,
Caladea, Noto CJK subsets) are OFL/Apache.

## License

HermesOffice is licensed under the [Apache License 2.0](LICENSE), with one
exception: the `ee/` directory is reserved for future enterprise modules and
is covered by the [HermesOffice Enterprise License](ee/LICENSE).

The HermesOffice and Genspark names and logos are trademarks of Mainfunc, Inc.
The Apache-2.0 license does not grant permission to use them (see section 6);
forks should use their own branding.

---

<p align="center">
  <strong>HermesOffice</strong> is designed and built by
  <a href="https://zeroagency.ai">ZeroAgency.ai</a> — an independent AI product
  studio.<br>
  If the suite saves you a Microsoft 365 subscription, a star goes a long way:
  <a href="https://github.com/criptogus/HermesOffice">⭐ criptogus/HermesOffice</a>
  · <a href="https://github.com/criptogus/HermesOffice/issues">Report a bug</a>
  · <a href="CONTRIBUTING.md">Contribute</a>
</p>
