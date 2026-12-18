# Installing Calyx

Download the packages from the [latest release](https://github.com/JurgenLeitner/calyx-mail/releases/latest)
(or `gh release download --repo JurgenLeitner/calyx-mail`)
and verify the SHA-256 checksums listed in the release notes.

## Windows 11

### Installer (recommended)
1. Run `Calyx-Setup-<version>.exe`.
2. SmartScreen may say "Windows protected your PC" because personal builds are
   not code-signed: click **More info → Run anyway**.
3. Choose *Only for me* (no admin rights needed) or *Anyone who uses this computer*.
4. **Choose the install folder.** On machines with a D: drive the installer
   proposes `D:\Programs\Calyx`; change it if you prefer.
5. **Shortcuts page**: tick *Create a desktop shortcut* if you want one (a Start
   menu entry is always created). Updates keep your earlier choice. To pin Calyx
   to the taskbar, start it, right-click its taskbar button → *Pin to taskbar*.
   Shortcuts can be added or removed later in *Settings → Window & startup*.
6. Start Calyx from the Start menu or desktop shortcut.

Application data goes to `%APPDATA%\Calyx`. Uninstall from *Settings → Apps*;
data is kept unless you delete `%APPDATA%\Calyx` (or use *Reset application data* first).

### Portable
Put `Calyx-Portable-<version>.exe` in any folder (e.g. `D:\Apps\Calyx`) and run it.
All data is kept in `Calyx-data` beside it. The portable exe unpacks itself to a
temporary folder on each start, so it starts a little slower than the installed app.

## Arch Linux (incl. Omarchy / Hyprland)

### pacman package
```bash
sudo pacman -U calyx-<version>-x64.pacman
```
Runtime dependencies: `gtk3 nss alsa-lib libsecret libnotify libxss`.
For encrypted session storage make sure a Secret Service keyring runs
(`gnome-keyring` — present on Omarchy — or KWallet).

### PKGBUILD
`packaging/arch/PKGBUILD` repackages the release `tar.gz` into a native package:
```bash
cd packaging/arch && makepkg -si
```

### AppImage
```bash
chmod +x Calyx-<version>-x86_64.AppImage && ./Calyx-<version>-x86_64.AppImage
```

### Wayland / Hyprland notes
* Calyx starts natively on Wayland (`--ozone-platform-hint=auto`).
* With tiling, the integrated title bar remains as a compact toolbar. To use
  your compositor's decorations instead: Settings → Window & startup →
  *Use the native window frame* (restart).
* Example Hyprland rules (`~/.config/hypr/hyprland.conf`):
  ```
  windowrulev2 = float, class:^(calyx)$, title:^(Save attachment)$
  bind = SUPER, M, exec, calyx
  ```
* Notifications use the freedesktop notification service (mako/dunst/swaync).
* Tray icon requires a StatusNotifier host (e.g. Waybar's `tray` module).

Data folder: `~/.config/Calyx`.
