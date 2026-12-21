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
- **Attachment viewer libraries**, bundled unmodified in `dist/ui/vendor/`, each with its licence file:
  - **PDF.js** (pdfjs-dist 6.5.438) — © Mozilla Foundation, Apache License 2.0.
  - **docx-preview** 0.4.1 — © Volodymyr Baydalka, Apache License 2.0.
  - **JSZip** 3.x — © Stuart Knightley and contributors, dual MIT / GPL-3.0 (used under MIT).
  - **SheetJS Community Edition** 0.20.3 — © SheetJS LLC, Apache License 2.0
    (from the official SheetJS distribution).
  - **fflate** 0.8.4 — © Arjun Barrett, MIT.
- Calyx's interface icons are original work for this project. The app icon artwork
  (`assets/icon-art.png`, the origami bird) was supplied by the project owner for Calyx.
