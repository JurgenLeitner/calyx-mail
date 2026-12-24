# Project status

_Last updated: 2026-12-24 — v1.6.0_

## Where things are

| Item | Location |
|---|---|
| Repository | https://github.com/JurgenLeitner/calyx-mail (public since 2026-12-18; rulesets protect `main` and `v*` tags) |
| Local working copy | `D:\Dev\calyx-mail` |
| Reference clones (not part of repo) | `D:\Dev\_ref\electronmail`, `D:\Dev\_ref\webclients` (sparse) |
| ElectronMail reference | branch `reference/electronmail` (unmodified), remote `electronmail-upstream` (push disabled) |

## Milestones

| Milestone | Status | Notes |
|---|---|---|
| M0 Setup & assessment | ✅ | Private repo; ElectronMail & WebClients analysed; Option B selected (ARCHITECTURE.md) |
| M1 Foundation | ✅ | Identity "Calyx" (`app.calyx.mail`), own icon/data dir; direct Proton connectivity; no Bridge/DB/sync; basic storage mgmt |
| M2 Visual redesign | ✅ (signed-in mailbox look to be verified by owner) | Design system, 6 themes, shell, settings, token + refinement layers, AI hiding, sign-in fixes |
| M3 Storage & desktop | ✅ | Cache cap, monitoring, cleanup, crash-dump removal, notifications, badge, tray, shortcuts, downloads, autostart |
| M4 Testing & hardening | ✅ automated / ⏳ manual | v1.6.0 on Windows: unit 36/36, main 22/22, attachments 28/28, mailbox 9/9, Office 11/11, pasted text 7/7, sending 14/14, packaged smoke. v1.5.1 on all platforms: unit 34/34 (Windows, macOS, Linux); app tests on Windows and macOS only: main 22/22, attachments 28/28, mailbox 9/9 (macOS 7/7), Office 11/11, pasted text 7/7; packaged smoke pass on Windows and macOS (Intel). The app tests do not run on Linux. Owner confirmed pasted text works in Proton's own composer (2026-12-22); rest of the signed-in checklist in docs/TESTING.md pending |
| M6 Desktop integration | ✅ automated / ⏳ manual | Minimise to tray, tray update items, shortcuts in Settings, installer shortcut page (compiled; install run by owner) |
| M7 Attachment viewer | ✅ automated / ⏳ manual | In-memory capture via Proton's own decryption; sandboxed viewer windows; 25 e2e checks incl. disk use, crash and shutdown cleanup; signed-in check by owner |
| M8 macOS | ✅ released in 1.2.0 / ⏳ manual | Mac adaptation merged from `feature/macos`; built, ad-hoc signed and e2e-tested on GitHub's macOS runners; hands-on test by a friend pending (docs/MAC_TESTING.md) |
| M9 Send from Windows | ✅ | v1.6.0: files from Explorer, the desktop icon and drops on the mailbox, and email links; 14 e2e checks on Windows; owner confirmed all of it in the signed-in mailbox (2026-12-23) |
| M5 Packaging & release | ✅ | Windows NSIS + portable built locally and smoke-tested; Linux AppImage/pacman/tar.gz built and unit-tested on GitHub Actions (Ubuntu); v1.0.0 released; v1.0.1 (Settings refresh fix) released; v1.1.0 (tray, shortcuts, updates, attachment viewer) released; v1.2.0 (macOS, blob release fix, About and licence) released; v1.2.1 (in-app updater) released; v1.3.0 (mailbox extras: actual dates, labels first, wider separator, message windows; Proton gear hidden) released; v1.3.1 (actual dates and message windows on macOS) released; v1.4.0 (Word markup, Excel formula results, PowerPoint drawing engine, attachments in message windows) released; v1.4.1 (attachment chips in the message list open the viewer) released; v1.5.0 (right-click menu, spelling languages, link hints, taskbar icon in tray mode, new icon, draft-first releases) released; v1.5.1 (pasted text in a chosen font and size) released |

## Key technical decisions

See ARCHITECTURE.md §3 (decision log). Highlights: live Proton web app in a
preload-free sandboxed view; CSS-only presentation on Proton theming variables
with automatic fallback; Proton telemetry and Lumo AI blocked by default;
HTTP cache capped from the allowance; shader cache disabled; cookie encryption fuse.

## Acceptance criteria (§12) — current evidence

| # | Criterion | Status |
|---|---|---|
| 1 | Direct Proton, no Bridge | ✅ by design + E2E (Proton hosts only) |
| 2 | Auth & 2FA | ⏳ owner (Proton's own flow, unchanged) |
| 3–4 | Proton functionality; changes reflected | ⏳ owner checklist (Proton's own client, unchanged) |
| 5–8 | No archive; bodies/attachments not retained; on-demand | ✅ by design; storage inventory shows only cache/session; ⏳ owner measurements while signed in |
| 9 | No custom search/indexing | ✅ none exists |
| 10 | Proton search available | ⏳ owner |
| 11 | Content indexing off by default | ✅ Proton default off; Calyx setting off; detection + warning |
| 12–13 | Storage controlled; monitoring & cleanup | ✅ E2E (report + cleanup) |
| 14 | No unauthorised destinations | ✅ E2E observed hosts; network policy unit tests |
| 15 | No AI/telemetry/analytics | ✅ none in Calyx; Proton's blocked by default |
| 16 | Windows 11 & Arch | ✅ Windows tested / ⏳ Arch runtime test by owner (packages build + unit tests pass in Linux CI; no Linux machine available to the developer) |
| 17–18 | Visual improvement; responsive | ✅ shell & sign-in screenshots; ⏳ owner mailbox review |
| 19 | Proton security not weakened | ✅ no CSP/header changes, no scripts in Proton's main world (helpers run in isolated worlds, see SECURITY.md), sandbox, fuses |
| 20 | Installable without dev tools | ✅ installer/portable |

## Known issues / limitations

* Mailbox refinements were written against Proton's source (Dec 2026) but could
  not be visually verified signed-in by the developer (no access to a real
  mailbox by design). The automatic fallback limits the impact; please report
  anything odd and use safe mode meanwhile.
* Storage allowance is a managed soft limit (Chromium has no global cap); see STORAGE.md.
* Notification click focus: relies on Proton calling `window.focus()`; if a
  click does not raise the window on some Linux compositors, use the tray.
* Builds are not code-signed (SmartScreen warning on first run).
* Installed size (~310 MB) is dominated by Electron/Chromium.
* Attachment capture relies on Proton's attachment list markup (`data-testid="attachment-item…"`) and its file-saver download; if Proton changes it, clicks fall back to Proton's own preview. Verified against Proton's source and synthetic markup, not yet against the signed-in mailbox.
* PowerPoint preview draws shapes, connectors, text, pictures and tables, but some effects can differ from PowerPoint, and animations and embedded media are not shown (docs/USER_GUIDE.md); legacy .doc/.ppt are not previewed.
* Pasted-text styling relies on Proton's composer markup (`rooster-iframe`, `#rooster-editor`); if Proton changes it, text pastes as Proton normally does.
* Sending from outside relies on Proton's `open-composer-with-mailto` event, New message button and composer file field; if Proton changes them, Calyx says so and files are attached by hand.
* "Send with Calyx" sits under *Show more options* on Windows 11: the short menu needs a signed package.
* Taskbar pinning cannot be automated on Windows (guidance shown instead).
* No forensic-erasure guarantee for temporary data; see STORAGE.md → Attachment previews.
* Windows unread badge shows the count of the *current* folder (from Proton's title).

## Next steps

1. Owner: run docs/TESTING.md manual checklist signed in (incl. the attachment-viewer section); record storage numbers in STORAGE.md.
2. Owner: install on Omarchy/Hyprland from the pacman package; verify Wayland, tray, notifications.
3. Tune `resources/proton/refinements.css` against the real signed-in mailbox (screenshots welcome).
4. Optional: `mailto:` handler on Linux and macOS; Ctrl+F find-in-page for the open message.
