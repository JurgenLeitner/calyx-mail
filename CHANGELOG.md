# Changelog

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
