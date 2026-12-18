# Calyx

**A lightweight, privacy-first desktop interface for Proton Mail.**
Independent personal project — **unofficial**, not affiliated with or endorsed by Proton AG.
Licensed under the GNU GPL v3 or later (see [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md)).

Calyx is a redesigned desktop *window onto* Proton Mail, not a traditional
mail client. It loads the official, current Proton Mail web application
directly from Proton and gives it a calmer, more polished look, proper
desktop integration and tight control over local storage.

- **Direct Proton access** — no Proton Bridge, no IMAP/SMTP, no backend, no cloud.
- **No mailbox archive** — messages and attachments are fetched from Proton on demand.
- **Proton's own security** — Proton's login, 2FA, end-to-end encryption and
  HTML sanitisation run unchanged. Calyx adds CSS and a few small helpers that
  run apart from Proton's code (see [SECURITY.md](SECURITY.md)).
- **Six designed themes** (Linen, Porcelain, Sage, Dusk, Graphite, Evergreen),
  accent colours, density, list highlighting styles, interface scale,
  automatic light/dark switching.
- **Mailbox extras** (each optional) — actual dates instead of "Yesterday" and
  double-click to open a message in its own window; on Windows and Linux also
  Labels before Folders, a wider-ranging column separator and no upgrade offers.
- **Storage control** — managed allowance (100 MB / 250 MB / 500 MB / 1 GB / custom),
  live breakdown, one-click cleanup.
- **No AI, no telemetry, no analytics.** Proton's own diagnostics endpoints and AI assistant are blocked by default.
- **Safe mode** — one click returns to Proton's standard interface if a Proton update ever conflicts with the styling.

Windows 11 and Arch Linux (including Omarchy / Hyprland, Wayland) are supported.
A macOS build (Apple Silicon and Intel, macOS 12 or later) is new and still being tested.

## Install

See [docs/INSTALL.md](docs/INSTALL.md). In short:

| Platform | Package |
|---|---|
| Windows 11 | `Calyx-Setup-<version>.exe` (asks where to install, proposes `D:\Programs\Calyx`) or `Calyx-Portable-<version>.exe` |
| macOS 12+ (testing) | `Calyx-<version>-mac-arm64.dmg` (Apple Silicon) or `Calyx-<version>-mac-x64.dmg` (Intel). Not notarised: see INSTALL.md for the one-time approval |
| Arch Linux | `calyx-<version>-x64.pacman` (`sudo pacman -U …`), `Calyx-<version>-x86_64.AppImage`, or `packaging/arch/PKGBUILD` |

Packages are attached to the [releases](https://github.com/JurgenLeitner/calyx-mail/releases) of this repository.

## Use

See the [user guide](docs/USER_GUIDE.md). Sign in exactly as on proton.me;
all Proton features (folders, labels, search, contacts, composer, identities,
2FA, …) work as usual and every change is made on Proton's servers.

## Documentation

| Document | Contents |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Architecture assessment (options A/B/C) and the selected design |
| [SECURITY.md](SECURITY.md) | Threat model, hardening, confidentiality guarantees |
| [STORAGE.md](STORAGE.md) | What is stored where, measurements, allowance behaviour and limits |
| [DESIGN.md](DESIGN.md) | Design system, themes, tokens, Proton integration points |
| [DEVELOPMENT.md](DEVELOPMENT.md) | Building, testing, releasing, upstream maintenance |
| [CHANGELOG.md](CHANGELOG.md) | Release history |
| [PROJECT_STATUS.md](PROJECT_STATUS.md) | Milestones, decisions, known issues, next steps |
| [NOTICE.md](NOTICE.md) | Licences and attribution |

## Licence

GPL-3.0-or-later. See [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md).
