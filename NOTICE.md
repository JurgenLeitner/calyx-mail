# Notices and attribution

Calyx is licensed under the GNU General Public License v3.0 or later (see `LICENSE`).

## ElectronMail

Calyx's architecture assessment and several hardening ideas (non-persistent
patterns, user-agent purification, Proton entry-point handling) were informed by
**ElectronMail** — https://github.com/vladimiry/ElectronMail — Copyright © Vladimir
Yakovlev, licensed under GPL-3.0. The complete, unmodified ElectronMail source
history is kept for reference on the `reference/electronmail` branch of this
repository, with its original `LICENSE`. No ElectronMail source files are
shipped in Calyx builds.

## Proton WebClients

Calyx loads the official Proton Mail web application at runtime from Proton's
servers. It does not bundle or modify Proton code. The names of Proton's public
theming custom properties and a small set of CSS class names used by the
presentation layer were taken from **Proton WebClients** —
https://github.com/ProtonMail/WebClients — Copyright © Proton AG, GPL-3.0.
`@proton/styles` is © Proton AG under the ISC-style licence in that package.

"Proton" and "Proton Mail" are trademarks of Proton AG. Calyx is an independent
project and is not affiliated with or endorsed by Proton AG.

## Bundled assets

- **Inter** typeface (variable, Latin subset) — © The Inter Project Authors,
  SIL Open Font License 1.1 (`dist/ui/fonts/Inter-LICENSE.txt`), via
  `@fontsource-variable/inter`.
- **Electron / Chromium** — see `LICENSE.electron.txt` and `LICENSES.chromium.html`
  shipped alongside the application.
- Calyx icons and app icon are original work for this project.
