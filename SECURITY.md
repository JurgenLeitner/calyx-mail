# Security and confidentiality

Calyx is used for confidential and potentially privileged correspondence.
Its security model is deliberately simple: **Proton's own web client does all
security-sensitive work, unchanged; Calyx adds presentation only.**

## Guarantees

| Area | What Calyx does |
|---|---|
| Authentication, 2FA, encryption | Proton's web client handles them unchanged (SRP login, TOTP/FIDO2 as supported by Chromium, OpenPGP in-page). Calyx never sees passwords, keys or plaintext. |
| Mail content | Never read, stored, logged or transmitted by Calyx. Message bodies are rendered by Proton in sandboxed iframes; Calyx CSS never targets them. |
| Destinations | The Proton view may contact Proton hosts only (`*.proton.me`, `*.protonmail.com/.ch`, `pm.me`). Third-party scripts, styles, fonts, frames, XHR and sockets are blocked. Remote images in e-mails load only when Proton's own remote-content setting allows them. |
| Telemetry | None in Calyx. Proton's diagnostic endpoints (`/api/data/v1/stats`, `/api/data/v1/metrics`, `/api/core/v4/reports/sentry`, CSP reports, `reports.proton.me`) are blocked by default. User-initiated Proton bug reports still work. |
| AI | None in Calyx. Proton's AI assistant (Lumo) entry points are hidden and `lumo.proton.me` is blocked by default (toggle in Privacy & security). |
| Crash reports | No crash reporter is started. Any local Chromium crash dumps are deleted at every start. |
| Logs | Warn-level only, 2 × 256 KB, sanitised (no URLs with paths, no addresses, no tokens, no titles, no content). |
| Repository | Profiles, cookies, preferences, `.eml/.mbox/.har` are git-ignored; tests use throw-away synthetic profiles and only Proton's public sign-in page. |

## Electron hardening

* `app.enableSandbox()`; every renderer is sandboxed with `contextIsolation: true`,
  `nodeIntegration: false`, `webSecurity: true`, `allowRunningInsecureContent: false`.
* **No preload in the Proton page.** The only preload is for the local shell
  page and exposes two functions (`invoke`, `on`) restricted to an allow-list of
  channels. The main process additionally verifies that every IPC call comes
  from the main window's top frame at `calyx://app`, validates every argument
  and sanitises preference patches (prototype-pollution safe, enum/range checked;
  colours must match `#rrggbb` so no CSS can be injected through preferences).
* Shell UI is served from the app bundle over a privileged `calyx://` scheme
  with a strict CSP (`default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'none' …`)
  and its session cannot reach the network at all.
* Navigation: the Proton view may navigate only to `mail.proton.me`,
  `account.proton.me`, `verify.proton.me`. Everything else (links in e-mails,
  other Proton products) opens in the default browser, and only for `https:`,
  `http:` or `mailto:`. `<webview>` is forbidden. Pop-ups are allowed only for
  Proton's own `blob:`/`about:blank` previews and are hardened identically.
* Permissions: notifications (if enabled), sanitized clipboard write and
  fullscreen only. Camera, microphone, geolocation, MIDI, USB/HID/serial,
  screen capture and external-protocol launching are denied.
* User-Agent is a plain Chrome UA (no `Electron/…` or app token) to avoid a
  unique fingerprint.
* DevTools are disabled in packaged builds unless started with `--calyx-devtools`.
  A packaged build exits if started with remote-debugging or inspector switches
  without that flag.
* **Electron fuses** (set at package time): `RunAsNode` off,
  `EnableNodeOptionsEnvironmentVariable` off, `EnableNodeCliInspectArguments` off,
  `EnableEmbeddedAsarIntegrityValidation` on, `OnlyLoadAppFromAsar` on,
  **`EnableCookieEncryption` on** (cookies encrypted with DPAPI on Windows, the
  login Keychain on macOS and the Secret Service / KWallet keyring on Linux), `GrantFileProtocolExtraPrivileges` off.
* No `executeJavaScript` in the Proton main world. Two read-only probes run in
  isolated worlds: one checks for the presence of layout class names, one counts
  IndexedDB databases named `ES:*:DB` (Proton search index). Neither reads content.
* **Mailbox helper (isolated world 1004).** Proton's own scripts
  can neither see nor call it. It reads only the full date Proton already puts on
  each list date (`<time datetime>`) and writes a short label into a data attribute
  that Calyx's CSS displays, the message ID of a double-clicked list row, and the
  list width while the separator is dragged. It reads no subjects, senders or
  message text, stores nothing in the page and sends nothing over the network; it
  reports to Calyx through console messages carrying a random per-run prefix, which
  the main process validates. A double-click opens a normal hardened Proton window
  (same `persist:proton` session, same navigation guards, sandbox and CSS) whose
  URL is built only from a validated label and message ID; its window title is fixed
  so the subject and address stay out of the window list.
* **Right-click menu and link hint.** The menu is built in the main process from
  what Chromium reports for the click (link, selection, misspelled word); nothing is
  injected for it. "Open link in browser" uses the same safe opener as clicked links
  (http, https and mailto only); Proton's own links are never sent to the browser.
  The link hint is a text-only element added by isolated world 1005 when Chromium
  reports a hovered link; it shows the address as the browser would open it
  (look-alike domains in punycode), loads nothing and reads nothing from the page.
* **Pasted text (isolated world 1006).** In Proton's composer frame a capture-phase
  paste listener restyles a copy of the clipboard's HTML (font and size only; style
  sheets, scripts, comments and classes are dropped) or turns plain text into HTML, and
  hands it to Proton's editor as a normal paste, so Proton's own paste sanitising still
  runs. Pastes with files (pictures) are not touched. The font comes from a fixed list;
  nothing is stored or sent.
* **Messages started elsewhere (isolated world 1007, `main/send.ts`).** Email links, files
  passed on the command line and files dropped on the mailbox open a new message through
  Proton's own `open-composer-with-mailto` event and its composer's file field. Any program can
  start Calyx with arguments, so they are treated as hostile: links are rebuilt from recipient,
  subject and text only (control characters removed, no attachments, 30,000 characters at
  most), and a start as link handler ignores every other argument, so a web page can never
  attach a file. Files named on the command line are handed to the field by Chromium's
  in-process debugger (`DOM.setFileInputFiles`, as a file dialog does), attached only for that
  moment and without opening a port; Calyx does not read, copy or log them. Dropped files stay
  in the page. **Nothing is sent without the user pressing Send.**
* **Windows entries (`main/windows-entries.ts`)** are written under `HKEY_CURRENT_USER` only,
  by the installed app, can be turned off in Settings and are removed by the uninstaller.
* **Spelling.** Windows and macOS use the system's spell checker. On Linux, Chromium
  downloads each chosen dictionary once from Google (no text is sent), so spell
  checking is off by default there and that one host is allowed only while it is on.
* Proton's settings gear and (Windows/Linux, optional) its upgrade button are only
  hidden with CSS. *Settings → Mailbox layout → Proton Mail settings* opens
  `https://account.proton.me/mail` in your default browser, which has its own
  sign-in; Calyx passes no session to it.

## Session data protection

Proton's session lives in the `persist:proton` partition (cookies + local
storage) inside the application data folder, protected by the OS user account
and cookie encryption. Options:

* **Sign out when Calyx quits** clears the Proton session on every exit.
* **Reset application data** removes everything and restarts.

On Linux without a running keyring, Chromium falls back to a static key for
cookie encryption; install/enable `gnome-keyring` or KWallet (Omarchy ships
`gnome-keyring`) for real protection.

## Attachment viewer

Attachments are retrieved and decrypted **only by Proton's own code**, only when
you click one. Calyx never talks to Proton's API itself and never sees keys.

* **Capture.** A small script in a separate *isolated world* (1003) of the Proton
  page — invisible to Proton's and to e-mail content's JavaScript — listens for
  trusted clicks on Proton's attachment list. Instead of Proton's preview it
  presses Proton's own *Download* action. Proton decrypts in the page and hands
  the browser an in-memory `blob:` URL; Calyx cancels that download and reads the
  blob (again from the isolated world) straight into main-process memory. Nothing
  is written to disk. A fallback, used only if the blob cannot be read, lets
  Chromium write it to the private temp folder, reads it back and deletes it at once.
* **Viewer windows** are ordinary sandboxed `BrowserWindow`s: `contextIsolation`,
  `sandbox`, no Node, `webSecurity`, no webviews, a narrow preload
  (`window.calyxViewer`, 8 invoke channels, each checked to come from that viewer's
  own frame). They use their own **in-memory** session (`calyx-preview`, no
  persistent cache); it is cleared when the last viewer closes.
* **Rendering is isolated twice.** The viewer chrome (`calyx://viewer`) has no access
  to file contents beyond the bytes it is given; the file is drawn in an iframe on a
  *different origin* (`calyx://render`) with `sandbox="allow-scripts allow-same-origin"`.
  The file bytes are transferred with `postMessage`.
* **No network.** The preview session blocks every request except `calyx://viewer`,
  `calyx://render`, `blob:` and `data:`; CSPs (`VIEWER_CSP`, `RENDER_CSP` in
  `src/main/security.ts`) repeat that (`connect-src`/`img-src` limited to self, blob, data).
  The e2e test confirms viewer windows make no network requests.
* **Nothing executes.** PDF: pdf.js with `isEvalSupported:false`, no scripting, no
  XFA. Office: SheetJS with `bookVBA:false`, docx-preview and Calyx's own PPTX reader
  (`render/pptx.ts`) draw from the file's XML; macros, OLE objects and embedded code are
  never run. Excel formulas that have no stored result are calculated by a small
  interpreter (`render/formula.ts`) over the workbook's own cells: no `eval`, no external
  links, no network. Word files are adjusted in memory only (moved text shown as
  changes) before rendering. HTML attachments are sanitised and
  shown in a script-less sandboxed iframe with a CSP that loads nothing remote.
  Scripts (`.js`, `.ps1`, `.sh` …) are shown as plain text. Programs and installers
  (`.exe`, `.msi`, `.lnk`, `.bat`, `.AppImage`, `.iso` …) are never offered for opening.
* **No permissions** except full screen; downloads and navigation inside viewers are
  blocked; links in documents ask before opening in your browser (http/https/mailto only).
* **External apps** are never launched automatically. *Open in another app* asks
  first, warns that other apps keep their own caches, writes a private copy (0600,
  in the access-restricted temp folder) and deletes it when the viewer closes.
* All renderer libraries are bundled (see NOTICE.md); no cloud viewer, conversion
  service or AI is involved.

## macOS builds

The Mac app is signed **ad hoc** (`codesign -s -`) after the fuses are flipped, so
its code signature covers the whole bundle and macOS detects any later change,
but it carries no Apple Developer ID and is not notarised: Gatekeeper asks the
user to approve it once (docs/INSTALL.md). Notarisation would need a paid Apple
Developer account. No hardened runtime and no extra entitlements are requested.

## Updates

There is no background update check or download. Only when you choose
*Check for updates* does Calyx contact GitHub:

* It asks `api.github.com` for the latest regular release of this repository
  (pre-releases are ignored), using a separate in-memory session with no cookies
  and no cache, and a generic `Calyx-Updater` user agent. Nothing about your
  account, mailbox or computer is sent; GitHub sees your IP address, as it would
  if you opened the releases page in a browser.
* If the release is newer, Calyx says so and asks before downloading anything.
  It accepts only files attached to that release of this repository, picks the
  one for your system (installer, portable, AppImage, pacman/tar.gz or Mac disk
  image) and downloads it to your Downloads folder (portable and AppImage: next
  to the current file).
* The download must match the SHA-256 listed in the release's `SHA256SUMS-*.txt`;
  otherwise it is deleted and nothing runs. Both come from the same GitHub
  release over HTTPS, so this guards against damaged or swapped downloads, not
  against a compromised GitHub account. Calyx builds are not code-signed.
* Calyx asks again before closing and starting the normal installer (or the new
  version, or the disk image on macOS; Linux packages are left for you to install).

*Install update from file* (installed Windows build only) remains for offline
use: it accepts a file named `Calyx-Setup-x.y.z.exe` with a newer version,
verifies it against `SHA256SUMS-windows.txt` when that file sits beside it, asks
for confirmation and only then runs it.

## What Calyx does *not* protect against

* Malware running as your user account (it could read any app's data).
* A compromised Proton web client (Calyx trusts Proton's code, as the browser does).
* Unsigned binaries: Calyx builds are not code-signed; verify SHA-256 sums
  from the release notes.

## Reviewing upstream security updates

See DEVELOPMENT.md → *Maintenance*. In short: update Electron promptly when a
Chromium security release ships; Proton's web client updates itself.

## Reporting

Please report security problems privately through the repository's **Security → Report a vulnerability**
page rather than in a public issue.
Never paste mailbox content, credentials or session data into issues or logs.
