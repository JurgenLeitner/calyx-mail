# Changelog

## 1.6.0 — 2026-12-23

### Added
- **Send with Calyx (Windows).** Right-click one or more files and choose *Send with Calyx*
  (on Windows 11 under *Show more options*) to start a new message with them attached.
  Dropping files on the Calyx desktop icon does the same.
- **Drop files anywhere on the mailbox** to start a new message with them attached. Dropping
  on a message you are writing still adds them to that message.
- **Email links (Windows).** Calyx can be chosen as the email app in Windows, so clicking an
  email address opens a new message with recipient, subject and text filled in.
- *Settings → Window & startup → Sending from other apps* turns these entries on or off
  (installed app only). Calyx only prepares messages; nothing is sent until you press Send.

## 1.5.1 — 2026-12-21

### Added
- **Pasted text in your font.** Text pasted into an e-mail you are writing takes the font and
  size you choose (Helvetica 14 px to start with), keeping bold, lists, links and colours.
  *Settings → Mailbox layout → Writing* chooses the font and size, or *Plain text* (no
  formatting at all) or *As copied* (as before). Pictures paste as usual.

## 1.5.0 — 2026-12-21

### Added
- **Right-click menu** in Proton's pages and message windows: cut, copy, paste, paste
  without formatting and select all in text fields; copy text; open a link in your browser
  or copy it; copy an e-mail address; copy a picture. Proton's own menu on message rows is
  unchanged.
- **Spelling suggestions** and "Add to dictionary" in the right-click menu, and **more
  languages**: English always, plus Russian, French, Spanish and German (right-click
  menu or Settings > Privacy & security; macOS uses its own languages).
- **Link hint:** with the pointer over a link to a website, its full address and "Click to
  open in your browser" appear in the lower left corner (Settings > Privacy & security).
- **Taskbar icon stays** when Calyx is closed to the tray on Windows and Linux: the window
  is minimised instead of disappearing (Settings > Window & startup, on by default).

### Changed
- **New icon:** an iridescent origami bird on a soft blue-violet tile, in the app, taskbar,
  tray, Dock and title bar, in the artwork's exact colours (the macOS menu bar shows its
  silhouette, as macOS requires).
- Releases are created as drafts, every file is downloaded and checked against its
  checksum (`scripts/verify-release.mjs`), and only then published.

## 1.4.1 — 2026-12-18

### Fixed
- Attachments clicked in the message list (the chips under each message in the middle
  column) now open in the Calyx viewer, like attachments inside an open e-mail, instead
  of Proton's own preview.

## 1.4.0 — 2026-12-18

### Fixed
- Attachments in a message opened in its own window now open in the Calyx viewer
  (before, they could only be saved). **Settings → Attachments → In message windows**
  chooses between *Open in viewer* and *Download*.
- Excel: sheets whose file states too small an area (common with files exported from
  other programs) are now shown in full instead of only part of their cells.

### Added
- **Word: tracked changes and comments.** Insertions and deletions in each reviewer's
  colour (hover for who and when), moved text, and numbered comments; the new
  **Markup** button shows or hides them.
- **Excel: formula results.** Files that store formulas without their results (often
  reports exported from other programs) now show calculated values instead of blanks.
- **PowerPoint: much closer to the original.** Lines, connectors and arrowheads, shape
  outlines and the full set of common shapes, theme colours and gradients, slide master
  and layout graphics, backgrounds, cropped pictures, styled tables, charts (from the
  data stored in the file) and SmartArt.

## 1.3.1 — 2026-12-18

### Changed
- **macOS**: actual dates in the message list and double-click to open a message in
  its own window now work on the Mac too (Settings → Mailbox layout → Mailbox extras).
  Sidebar order, the column separator and the upgrade button keep Proton's behaviour there.

## 1.3.0 — 2026-12-18

### Added (Windows and Linux; each can be switched off in Settings → Mailbox layout)
- **Actual dates** in the message list instead of "Yesterday" or weekday names.
- **Labels, then Folders, right below Starred** in the folder sidebar.
- **Double-click a message** to open it in a window of its own.
- **Wider column separator**: the list can be narrower (240 px) or wider (up to
  the reading pane's 320 px) than Proton allows; double-click the line to reset.
- Proton's **upgrade / offer button** in the top bar is hidden.

### Changed
- Proton's **settings gear** in the top bar is no longer shown (all platforms; it was
  easy to confuse with Calyx's settings). **Settings → Mailbox layout → Proton Mail
  settings** opens Proton's settings in your browser instead.
- Settings now always opens on Appearance (the tray's About item still opens About).
- The top bar keeps its right-hand spacing now that the gear is gone.
- On macOS only the gear change applies.

## 1.2.1 — 2026-12-18

### Changed
- **Check for updates now updates Calyx itself** instead of opening GitHub in the
  browser: it shows what's new in the latest release, downloads the right file for
  this computer, checks it against the published SHA-256 checksum and starts the
  normal installer (Windows), the new portable or AppImage file, or the Mac disk
  image. Linux packages are downloaded for you to install. Still only when you
  click; nothing is checked in the background. Beta testers are offered the
  regular release. *Install update from file* stays for offline use.

## 1.2.0 — 2026-12-18

Everything from the 1.2.0 test releases below, now a regular release for Windows,
Linux and macOS, plus:

### Added
- **About and licence** in the tray menu: opens Settings → About. The Licences section
  now states that Calyx is free software under GPL-3.0-or-later with no warranty and no
  liability, shows the full licence text (shipped inside the app, so it works offline)
  and links to the source code.

## 1.2.0-beta.2 — 2026-12-18 (test release for macOS)

(1.2.0-beta.1 was tagged but never published: its macOS build failed a storage test.)

### Added
- **macOS version (testing)** for Apple Silicon and Intel, macOS 12+: standard app menu
  (so ⌘C/⌘V, ⌘Q, ⌘H work), traffic lights in Calyx's title bar, window hides to the
  Dock on close, monochrome menu-bar icon, Dock unread badge, ⌘ shortcuts throughout,
  Keychain-protected cookies. Built, ad-hoc signed and tested on GitHub's Macs; not
  notarised (one-time approval in System Settings). Tester guide: docs/MAC_TESTING.md.

### Fixed
- Decrypted attachments could stay paged to disk in Chromium's blob storage for up to
  ~40 s when memory was tight (seen on macOS); Calyx now releases Proton's blob right
  after copying it, so the pieces go as soon as the page's memory is cleaned up, and
  clears blob storage at every start. See STORAGE.md → Limitations.

### Changed
- Repository is public: `main` and release tags are protected against deletion and
  rewriting; private vulnerability reporting, secret scanning and Dependabot alerts on.

## 1.1.0 — 2026-12-18

### Added
- **Attachment viewer.** Clicking an attachment opens it in its own native window
  (resizable, minimise/maximise/close, several at once, switch between the e-mail's
  attachments). PDF (pages, zoom, find, selectable text, password prompt), Word,
  Excel/ODS (values only), PowerPoint (simplified), images, text, CSV, audio, video,
  sanitised HTML and archive listings, all rendered locally with bundled libraries.
  Download button with save dialog; *Open in another app* for other formats, with a
  caches warning; programs never opened.
- Previews are held in memory only; private access-restricted temp folder used only
  for the fallback and for *Open in another app*, deleted on close, at quit and after
  a crash at the next start. Shown in Settings → Storage.
- Settings → **Attachments** (was Downloads): viewer on/off, Download buttons open viewer.
- **Minimise to the tray** option.
- Tray and About: **Check for updates…** and **Install update from file…** (Windows installed).
- Settings → Window & startup: add/remove **desktop** and **Start menu / launcher** shortcuts;
  installer page to choose the desktop shortcut (remembered on update).

### Changed
- Proton attachment API responses are never stored in the HTTP cache.
- Unit tests 17, e2e 18 + 25 attachment-viewer checks, packaged smoke covers the viewer.

## 1.0.1 — 2026-12-18

### Fixed
- Settings no longer show stale values (for example the Mode control) after the theme or safe mode is changed from the title bar or a shortcut while Settings is open.
- End-to-end tests now tolerate Proton's sign-in redirect instead of failing intermittently.

## 1.0.0 — 2026-12-17

First stable release.

### Added
- Hardened Electron 45 shell loading the live Proton Mail web app in a sandboxed,
  preload-free view; no Bridge, IMAP/SMTP, backend or mailbox database.
- Presentation layer built on Proton's theming variables, plus optional layout
  refinements with automatic fallback and a one-click safe mode.
- Six themes (Linen, Porcelain, Sage, Dusk, Graphite, Evergreen), accent presets and
  custom accents, system light/dark switching, density, selection/unread/read
  styles, reading width, collapsible sidebar, interface scale, reduce motion.
- Integrated title bar with folder name, unread count, status chips, reload,
  theme toggle and settings; native window controls overlay.
- Settings: Appearance, Mailbox layout, Notifications, Window & startup,
  Downloads, Storage, Privacy & security, About.
- Storage management: allowance presets (100 MB–1 GB, custom), live breakdown,
  cache/temp/search/log cleanup, reset, automatic monitoring and cleanup, HTTP cache cap,
  GPU shader cache disabled, crash dumps deleted at start.
- Privacy: Proton-only network policy, Proton telemetry and AI assistant blocked
  by default, UA purification, permission lockdown, Electron fuses incl. cookie encryption.
- Desktop: tray, close-to-tray, launch at login, start minimised, taskbar/launcher
  unread badge, download folder preference, keyboard shortcuts, single instance,
  window state persistence, Wayland support.
- Packages: Windows NSIS installer (choose location; proposes D:\Programs\Calyx),
  Windows portable, Linux AppImage, pacman, tar.gz and PKGBUILD.
- Unit tests (14) and end-to-end tests (15 checks) plus packaged-build smoke test.
