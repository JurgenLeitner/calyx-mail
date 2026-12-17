# Testing

## Automated (run by developers, no real mailbox)

| Suite | Command | Covers |
|---|---|---|
| Unit | `npm test` | prefs sanitising & prototype pollution, theme contrast (WCAG), CSS layers never touch message bodies or load resources, Proton AI hiding, title parsing never exposes addresses, network policy (Proton-only, telemetry, AI, http), UA purification, storage classification, log sanitising, IPC allow-list sync |
| End-to-end | `npm run test:e2e` | real app with a throw-away profile on Proton's public sign-in page: shell isolation, Proton page has no Node/preload/bridge, CSS injection, dark switch, safe mode, settings screens (screenshots), storage report & cleanup, IPC rejection, **all observed network hosts are Proton**, no crash dumps, log sanitised |
| Packaged | `node test/e2e/packaged-smoke.mjs` | release build: refuses debug switches, loads Proton, styles applied, portable data folder, first-launch storage |

Artifacts (screenshots, JSON reports) go to `test/.artifacts/` (git-ignored).

### Results — 2026-12-17, Windows 11, v1.0.0
* Unit: 14/14 pass. E2E: 15/15 pass. Packaged smoke: pass (Proton ready in ~1.1 s).
* Observed network hosts from the Proton view: Proton only.
* Fuses verified with `npx @electron/fuses read --app release/win-unpacked/Calyx.exe`.

## Manual acceptance (owner, signed in, on your own machine)

Developers never access the real mailbox; these checks require your account.
Record results and the storage numbers in PROJECT_STATUS.md.

**Connectivity & auth**
- [ ] Sign in without Proton Bridge; 2FA prompt (TOTP / security key) works.
- [ ] Restart: still signed in ("Keep me signed in").
- [ ] Add a second account via Proton's switcher; switch back and forth.

**Mail functionality** (verify each change also appears on proton.me / mobile)
- [ ] Inbox, Sent, Drafts, Archive, Spam, Trash, custom folders, labels, Starred.
- [ ] Compose with formatting, recipients autocomplete, attachment upload, send.
- [ ] Reply, reply all, forward; draft autosave; signatures; sending identity/alias switch.
- [ ] Move, archive, delete, label/unlabel, mark read/unread, star; multi-select bulk actions.
- [ ] Conversation view and message view; contacts.
- [ ] Proton search with filters returns results.
- [ ] Download an attachment (ask / fixed folder modes); "Show in folder" works.
- [ ] External link in an e-mail opens in the default browser.

**Presentation**
- [ ] Each theme; System mode follows OS changes; accent presets and custom colour.
- [ ] Density, selected/unread/read styles visible in the list.
- [ ] Reading width, sidebar collapse (Ctrl Shift B), interface size.
- [ ] Safe mode shows standard Proton; leaving restores styling.

**Desktop**
- [ ] Desktop notification for new mail; clicking it shows the window.
- [ ] Taskbar/launcher unread badge; tray menu; close-to-tray; launch at login.
- [ ] Window size/position restored; HiDPI scaling sharp; Wayland on Hyprland.

**Storage & privacy** — record total in Settings → Storage after:
- [ ] first login ___ MB · [ ] browsing 10 folders ___ MB · [ ] opening 50 messages ___ MB
- [ ] opening/downloading 5 attachments ___ MB · [ ] a week of normal use ___ MB
- [ ] restart ___ MB · [ ] Clear cache ___ MB
- [ ] "Proton databases" stays small (no search index) unless you enable it.
- [ ] Privacy & security → *This session*: only Proton hosts; telemetry/AI counts increasing is expected.

**Malicious content**
- [ ] Send yourself (from another account) an HTML e-mail containing `<script>`,
  `onerror=` handlers, a remote tracking image, a `javascript:` link and a
  phishing-style external link. Expect: no script runs, remote image blocked
  until you allow it in Proton, `javascript:` link inert, external link opens
  only in your browser after Proton's link confirmation.
