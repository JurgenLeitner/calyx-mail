# Architecture

## 1. Assessment (Milestone 0, 2026-12-17)

Three approaches were evaluated against the project's priorities
(security → Proton compatibility → minimal storage → visual quality →
simplicity → maintainability → performance).

### Findings that drove the decision

* **ElectronMail (v5.3.11, Electron 44)** does not load Proton's live site. Its
  build clones Proton's WebClients monorepo at a pinned tag, applies patches,
  and compiles several Proton apps locally (multi-GB checkout, hours per
  build). Its core value — a local encrypted database of the whole mailbox,
  full-text indexing, export, offline view — is exactly what this project must
  disable. After removing it, ElectronMail would be a very large Angular
  codebase whose remaining job is to show a pinned, lagging copy of Proton.
* **Proton WebClients** exposes a documented theming surface:
  `@proton/styles` defines semantic custom properties
  (`--background-norm`, `--text-weak`, `--interaction-norm` …) and an
  "optional" layer (`--optional-sidebar-background-color`,
  `--optional-email-item-unread-background-color`, `--optional-toolbar-*`,
  `--optional-navigation-current-item-*` …). Proton's own themes are nothing
  more than values for these variables. This is a stable, intended restyling
  hook that requires no code changes.
* **Proton's CSP** (`font-src 'self'`, strict `script-src`) means anything
  injected into the page must be CSS using Proton's own assets — which is also
  the safest possible integration.
* **Proton's official desktop app** (`applications/inbox-desktop`) is itself a
  thin Electron wrapper around the live web app, confirming this is a
  supported, durable model.

### Comparison

| Criterion | A — Modified ElectronMail | **B — Hardened wrapper + presentation layer** | C — Modified Proton web client |
|---|---|---|---|
| Proton compatibility | Lags: pinned WebClients tags, patch rebasing | **Always current** — loads Proton's live app | Lags; every Proton release must be rebuilt |
| Security | Large attack surface (local DB, IPC-rich preload in Proton page) | **Proton code unchanged; no code injected; sandboxed** | Self-built crypto/auth bundle; supply-chain risk |
| UI customisation | Full (own Angular shell) but Proton UI only via patches | **High** via Proton's theming tokens + scoped CSS; own shell UI | Total |
| Local disk | Heavy unless DB removed | **Minimal** (cache + session only) | Minimal |
| Performance | Heavier (DB, extra processes) | **Native web-app speed** | Same as B |
| Development complexity | Very high | **Low** | Very high (monorepo build, Yarn, patches) |
| Incorporating Proton updates | Manual, slow | **Automatic** | Manual, slow |
| Long-term maintenance | High | **Low** — Electron updates + CSS hooks | High |
| Auth/API incompatibility risk | Medium–high | **Lowest** (Proton runs its own client) | Medium |

**Selected: Option B.** It meets every mandatory requirement with the least
code, keeps Proton authoritative for auth, crypto, search and mail handling,
and inherits Proton's updates automatically. Its only real risk — Proton
renaming CSS classes — is contained by building the restyle on Proton's
theming variables, isolating class-based refinements in a separate layer,
probing for those classes at runtime and falling back automatically, and
offering a one-click safe mode.

ElectronMail remains available on the `reference/electronmail` branch as an
upstream reference (unmodified, licence intact).

## 2. Runtime architecture

```
┌──────────────────────────── BrowserWindow (frameless, native window controls overlay) ──┐
│  Shell page  calyx://app/renderer/index.html   (trusted, local, strict CSP)            │
│  ┌─────────────────────────────────────────────────────────────────────────────────┐   │
│  │ Title bar: brand · current folder · unread · status chips · reload · theme · ⚙ │   │
│  └─────────────────────────────────────────────────────────────────────────────────┘   │
│  ┌─ WebContentsView  partition "persist:proton"  (sandboxed, no preload) ──────────┐   │
│  │   https://mail.proton.me  — official Proton web app, unmodified code            │   │
│  │   + insertCSS: tokens layer · base layer · layout layer · refinements layer     │   │
│  └─────────────────────────────────────────────────────────────────────────────────┘   │
│  Settings / offline / crash screens are drawn by the shell; the Proton view is hidden │
│  while they are shown (it is never unloaded, so the session stays warm).               │
└────────────────────────────────────────────────────────────────────────────────────────┘
          ▲ IPC (invoke-only, allow-listed, sender-checked)          ▲ webRequest policy
          │                                                          │ permission policy
┌─────────┴──────────────────────────── Main process ───────────────┴──────────────────────┐
│ index.ts        bootstrap, identity, switches, IPC, actions                               │
│ window.ts       window/view composition, title parsing, shortcuts, status                 │
│ presentation.ts inject/remove CSS, layout probe & automatic fallback, safe mode           │
│ security.ts     calyx:// protocol, navigation/window-open guards, permissions             │
│ network.ts      request policy (Proton-only, telemetry/AI blocking), UA purification      │
│ storage.ts      measurement, cleanup, allowance enforcement, crash-dump removal           │
│ desktop.ts      tray, unread badge, downloads, launch at login                            │
│ prefs-store.ts  sanitised JSON preferences (atomic writes)                                │
└───────────────────────────────────────────────────────────────────────────────────────────┘
          shared/: themes.ts (design tokens) · proton-css.ts (CSS generation) · prefs.ts · ipc.ts
```

### Presentation layers injected into Proton

| Layer | Source | Purpose | Fragility |
|---|---|---|---|
| Tokens | `shared/proton-css.ts` `buildTokenCss` | Colours, accent scale, list states, surfaces — via Proton's own variables | Very low |
| Base | `buildBaseCss` | Sign-in background, hide Proton AI entry points (optional) | Low |
| Base | | Hide Proton's settings gear (all platforms) | Low |
| Layout | `buildLayoutCss` | Collapsible folder sidebar; Windows/Linux: upgrade button hidden, Labels/Folders order (flex `order`), date labels, list width | Low–medium (Proton markup) |
| Refinements | `resources/proton/refinements.css` | Density, nav shape, unread/selected markers, reading width, radii | Medium — auto-disabled if anchors vanish |

Safe mode removes all layers. The layout probe runs in an isolated world and
only checks for the presence of a few class names; it never reads content.

The mailbox helper (`main/mailbox.ts`, isolated world 1004) derives
short date labels from Proton's `<time datetime>`, opens a message window on
double-click (`data-element-id`) and takes over the list separator (Proton clamps
the list to 360 px … 50 %; Calyx allows 240 px … width − 320 px via a CSS variable).
It reports to the main process through prefixed console messages.

### Attachment viewer

```
Proton page (main world)            isolated world 1003            main process                  viewer window (calyx-preview session, in memory)
click attachment ──────────────────▶ intercept, press Proton's ──▶ will-download: cancel,  ──▶ calyx://viewer  (toolbar, preload calyxViewer)
Proton decrypts → blob: URL          Download                      read blob → Buffer            └ iframe calyx://render (sandboxed, other origin)
                                     fetch(blob) → base64 ────────▶ keep in memory                  pdf.js · docx-preview · SheetJS · fflate · text/CSV
```
Code: `src/main/attachments.ts`, `src/preload/viewer.ts`, `src/renderer/viewer/`,
`src/renderer/render/`, shared rules in `src/shared/viewer.ts`.

### Why no preload in the Proton page

Everything Calyx needs from the page is available without code in it: the
unread count and folder name come from `page-title-updated`, notifications are
Proton's own Web Notifications, downloads arrive through `will-download`.
Keeping the Proton renderer free of any Calyx code removes an entire class of
risks (prototype tampering, IPC exposure to mail HTML) and means Proton's
security model is exactly the one Proton ships.

## 3. Design decisions log

| Date | Decision | Reason |
|---|---|---|
| 2026-12-17 | Option B (wrapper + CSS presentation layer) | See §1 |
| 2026-12-17 | No preload / no injected JS in Proton page | Security, Proton fidelity |
| 2026-12-17 | Single persistent partition `persist:proton` | Proton's own multi-account switcher handles accounts |
| 2026-12-17 | Proton AI (Lumo) hidden and blocked by default (toggle) | "No AI" requirement; Proton's AI is opt-in for the user |
| 2026-12-17 | Proton diagnostic telemetry blocked by default (toggle) | "No telemetry" requirement |
| 2026-12-17 | GPU shader disk cache disabled | Saves ~10 MB with negligible cost |
| 2026-12-17 | Linux spell-check opt-in | Chromium fetches dictionaries from Google on Linux |
| 2026-12-23 | Send from Windows: per-user Explorer verb, desktop-icon drops, mailto registration and drops on the mailbox, all through Proton's own compose event and file field (world 1007) | Owner request. A Simple MAPI DLL for Word's "Send as attachment" was rejected: native code in two bitnesses inside Office, unsigned. The short Windows 11 menu needs a signed package |
| 2026-12-21 | Pasted text in the composer takes a chosen font and size: world-1006 capture listener rewrites a copy of the clipboard and re-dispatches it to Proton's Rooster editor | Owner request; Proton keeps pasted fonts, and re-dispatching keeps Proton's own paste handling (sanitising, images, undo) |
| 2026-12-21 | Native right-click menu (main process, from Chromium's context-menu data) with spelling languages; link hint in isolated world 1005; closing to the tray minimises (taskbar icon stays); draft-first releases with `scripts/verify-release.mjs` | Ported from Central Station; Proton has no menu for text and links, and Electron shows no status bar |
| 2026-12-17 | GPL-3.0-or-later | Compatible with ElectronMail and Proton WebClients licences |
| 2026-12-18 | Minimise to tray (option), tray update items, desktop/Start-menu shortcuts managed in Settings; installer shortcut page | User request; Windows cannot pin to the taskbar programmatically, so guidance only |
| 2026-12-18 | Updates: manual check (opens releases page) and install-from-file with SHA-256 check; no background updater | Private repository; no background network activity |
| 2026-12-18 | In-app updater (`src/main/updater.ts`): on click only, reads the latest release from the GitHub API, downloads the matching package, verifies SHA-256, starts the installer; own in-memory session; no electron-updater, no background checks | Repository is public now; owner wants the standard installer instead of a browser page; keeps the no-background-traffic rule |
| 2026-12-18 | Mailbox extras (Windows/Linux): actual list dates, Labels before Folders, wider separator, double-click message window, upgrade button hidden; Proton gear hidden everywhere, link to Proton settings in the browser | Owner request; macOS keeps Proton behaviour (owner request). Dates and double-click need a script, kept in an isolated world with no content access beyond dates and IDs |
| 2026-12-18 | Mac: actual list dates and double-click message windows enabled too; sidebar order, separator and upgrade button stay Proton's there | Owner request after 1.3.0 |
| 2026-12-18 | Office previews: Word markup (docx-preview changes/comments, authors via an in-memory tag), Excel formula results calculated by an own interpreter when the file has none, PowerPoint redrawn by an own SVG renderer (geometry, theme, lines/arrowheads, charts, SmartArt, masters) | Owner needs Office files for work; built-in keeps everything sandboxed and offline on every platform. An optional exact view through an installed Office app was deferred |
| 2026-12-18 | Attachment viewer: capture Proton's decrypted blob via isolated world 1003, keep in memory, render in sandboxed window + cross-origin sandboxed iframe with bundled pdf.js / docx-preview / SheetJS / fflate | Local-only processing, Proton's own decryption, no persistent cache; Proton's preview stays available (setting) |
| 2026-12-18 | Simplified home-made PPTX renderer instead of a library | No maintained, script-free PPTX renderer fit for a sandbox; text, pictures and tables are enough for preview |
| 2026-12-18 | macOS build via GitHub Actions; ad-hoc codesign after fuses, no notarisation | No Apple Developer account; free CI on the public repo; signature still covers the whole bundle |
| 2026-12-18 | Repository public; rulesets block deletion/force-push of `main` and deletion/moving of `v*` tags | A moved tag would rebuild a release and break its published checksums |
