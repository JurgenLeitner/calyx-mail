# Development

## Requirements

Node.js 24+, npm, Git. No other toolchain: TypeScript compiles with `tsc`, the
shell UI has no framework, and packaging uses electron-builder.

## Layout

```
src/main/       main process (security, window, storage, network, desktop)
src/preload/    shell-only preload (sandboxed; no local imports allowed)
src/renderer/   shell UI: index.html, shell.css (design system), shell.ts, settings.ts
src/shared/     themes (tokens), CSS generation, prefs schema, IPC contract
resources/      proton/refinements.css, icons
assets/         icon-art.png (app icon artwork), tray-template.svg (macOS menu bar)   build/  icon.png, installer.nsh
test/unit/      node:test unit tests     test/e2e/ Playwright-driven Electron tests
packaging/arch/ PKGBUILD                 .github/workflows/  CI builds
```

## Commands

```bash
npm ci                 # install (exact versions)
npm start              # build + run
npm run dev            # build + run with DevTools available
npm run typecheck
npm test               # unit tests
npm run test:e2e       # launches the real app with a throw-away profile (public sign-in page only)
npm run icons          # re-make icons from assets/ (artwork pixels copied as-is)
npm run dist:win       # Windows installer + portable  → release/
npm run dist:linux     # AppImage + pacman + tar.gz (run on Linux / CI)
npm run dist:mac       # dmg + zip, arm64 + x64, ad-hoc signed (macOS only; CI)
node test/e2e/packaged-smoke.mjs   # smoke test of release/*-unpacked
```

Environment for development only (ignored in packaged builds):
`CALYX_TEST_PROFILE=<dir>` (use a separate data folder), `CALYX_LOG_LEVEL=debug`.

## Rules

* **Never use your real mailbox from development tools.** Automated tests only
  load Proton's public sign-in page. Signed-in testing happens manually, in the
  installed app, by the owner (docs/TESTING.md).
* No credentials, profiles, cookies, HAR files, logs or mail in the repository
  (`.gitignore` enforces the common cases).
* Don't add runtime dependencies without a strong reason. (There are none today.)
* Colours only via tokens; Proton hooks only via the list in DESIGN.md.
* Never inject JavaScript into the Proton main world.

## Git workflow

* `main` — releasable. Substantial work happens on `feature/*` branches, merged
  with `--no-ff` so history shows each feature.
* `reference/electronmail` — unmodified ElectronMail history (read-only reference).
  Remote `electronmail-upstream` has its push URL disabled.
* Releases (draft first, publish last):
  1. Bump `package.json` (and `packaging/arch/PKGBUILD`), update CHANGELOG.md and PROJECT_STATUS.md, merge.
  2. Tag `vX.Y.Z`, push the tag, and create a **draft**:
     `gh release create vX.Y.Z --verify-tag --draft --title "Calyx X.Y.Z" --notes-file notes.md`.
     The notes are the CHANGELOG section plus the licence section:
     "Calyx is free software under the GNU General Public License v3.0 or later (`LICENSE`);
     third-party notices are in `NOTICE.md`."
  3. CI builds Linux and macOS and attaches them to the draft. Build Windows locally
     (`npm run dist:win`, `node test/e2e/packaged-smoke.mjs`), write `SHA256SUMS-windows.txt`
     (`sha256sum -b`), attach with `gh release upload`.
  4. `node scripts/verify-release.mjs vX.Y.Z` downloads every file and checks it against the
     attached checksums, all 12 files and the licence section.
  5. Only then publish: `gh release edit vX.Y.Z --draft=false --latest`.

## Maintenance

**Proton updates** arrive automatically (live web app). After a noticeable
Proton redesign:
1. Open Calyx; if the "Basic styling" chip appears, refinements were disabled automatically.
2. `npm run dev`, sign in with a test account, inspect class names, update
   `resources/proton/refinements.css` and the hook table in DESIGN.md.
3. Compare Proton's theme variables:
   `packages/styles/scss/base/custom-properties/_optionals.scss` and
   `packages/colors/themes/dist/*.theme.css` in ProtonMail/WebClients.

**Electron security updates** (monthly or on Chromium CVEs):
`npm i -D electron@latest`, `npm test && npm run test:e2e`, rebuild, release.
Check the Electron breaking-changes page for `WebContentsView`, `session`,
`protocol.handle` and fuse changes.

**Upstream reference**: `git fetch electronmail-upstream` and diff
`reference/electronmail` to review ElectronMail's handling of new Proton
behaviour (e.g. entry URLs, UA changes); port ideas, not code.

### Protected refs (public repository)
`main` cannot be deleted or force-pushed and `v*` tags cannot be deleted or moved
(GitHub rulesets "Protect main" and "Protect release tags", no bypass). If history
ever has to be rewritten, switch the ruleset off deliberately and back on afterwards.
Never re-push an existing tag: the build workflow would rebuild and replace that
release's packages, breaking its published checksums.
