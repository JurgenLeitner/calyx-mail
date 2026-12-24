/** Settings panel (rendered inside the shell; the Proton view is hidden meanwhile). */

import type {AppInfo, NetworkDiagnostics, ShortcutKind, ShortcutStatus, StorageReport} from "../shared/ipc.js";
import {PASTE_FONTS, PASTE_SIZES, SPELL_LANGUAGES, STORAGE_ALLOWANCE_PRESETS_MB, type Prefs} from "../shared/prefs.js";
import {ACCENT_PRESETS, THEMES, THEME_IDS, type ThemeId} from "../shared/themes.js";
import {platformKeys} from "../shared/keys.js";
import {action, formatBytes, h, invoke} from "./dom.js";
import {setIcon, type IconName} from "./icons.js";

const REPO_URL = "https://github.com/JurgenLeitner/calyx-mail";

export type SectionId = "appearance" | "mailbox" | "notifications" | "window" | "downloads" | "storage" | "privacy" | "about";

const SECTIONS: Array<{id: SectionId; label: string; icon: IconName}> = [
    {id: "appearance", label: "Appearance", icon: "palette"},
    {id: "mailbox", label: "Mailbox layout", icon: "layout"},
    {id: "notifications", label: "Notifications", icon: "bell"},
    {id: "window", label: "Window & startup", icon: "window"},
    {id: "downloads", label: "Attachments", icon: "paperclip"},
    {id: "storage", label: "Storage", icon: "database"},
    {id: "privacy", label: "Privacy & security", icon: "shield"},
    {id: "about", label: "About", icon: "info"},
];

type DeepPartial<T> = {[K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K]};

const icon = (name: IconName): HTMLElement => {
    const s = h("span");
    setIcon(s, name);
    return (s.firstElementChild as HTMLElement) ?? s;
};

export class SettingsPanel {
    private prefs!: Prefs;
    private info!: AppInfo;
    private section: SectionId = "appearance";
    private systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    private storageReport: StorageReport | null = null;
    private storageBusy = false;
    private shortcuts: ShortcutStatus | null = null;
    private shortcutError: string | null = null;

    constructor(
        private readonly nav: HTMLElement,
        private readonly body: HTMLElement,
    ) {
        window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => {
            this.systemDark = e.matches;
        });
    }

    async open(section?: SectionId): Promise<void> {
        [this.prefs, this.info] = await Promise.all([invoke<Prefs>("prefs:get"), invoke<AppInfo>("app:info")]);
        if (section) this.section = section;
        this.renderNav();
        this.renderPage();
        this.body.focus();
    }

    /** Re-read preferences changed elsewhere (title-bar toggle, shortcuts) and redraw in place. */
    async refresh(): Promise<void> {
        if (!this.prefs) return;
        [this.prefs, this.info] = await Promise.all([invoke<Prefs>("prefs:get"), invoke<AppInfo>("app:info")]);
        this.renderPage(true);
    }

    showSection(section: SectionId): void {
        this.section = section;
        this.renderNav();
        this.renderPage();
    }

    private async set(patch: DeepPartial<Prefs>): Promise<void> {
        this.prefs = await invoke<Prefs>("prefs:set", patch);
        this.renderPage(true);
    }

    // ------------------------------------------------------------------ chrome

    private renderNav(): void {
        this.nav.replaceChildren(
            h("h2", null, "Settings"),
            ...SECTIONS.map((s) =>
                h(
                    "button",
                    {
                        class: "nav-item",
                        "aria-current": s.id === this.section ? "page" : undefined,
                        on: {click: () => this.showSection(s.id)},
                    },
                    icon(s.icon),
                    h("span", null, s.label),
                ),
            ),
            h("div", {class: "nav-spacer"}),
            h("button", {class: "btn nav-close", on: {click: () => void action("close-settings")}}, icon("close"), h("span", null, "Back to mail")),
        );
    }

    private renderPage(preserve = false): void {
        const scroll = this.body.scrollTop;
        const focusedKey = (document.activeElement as HTMLElement | null)?.dataset?.["key"];
        const page = h("div", {class: "settings-page"});
        if (preserve) page.style.animation = "none";
        const builders: Record<SectionId, () => Node[]> = {
            appearance: () => this.appearance(),
            mailbox: () => this.mailbox(),
            notifications: () => this.notifications(),
            window: () => this.windowPage(),
            downloads: () => this.downloads(),
            storage: () => this.storage(),
            privacy: () => this.privacy(),
            about: () => this.about(),
        };
        page.append(...builders[this.section]());
        this.body.replaceChildren(page);
        if (preserve) {
            this.body.scrollTop = scroll;
            if (focusedKey) (this.body.querySelector(`[data-key="${CSS.escape(focusedKey)}"]`) as HTMLElement | null)?.focus();
        } else {
            this.body.scrollTop = 0;
        }
    }

    // ------------------------------------------------------------------ primitives

    private header(title: string, lede: string): Node[] {
        return [h("h1", {class: "page-title"}, title), h("p", {class: "page-lede"}, lede)];
    }

    private group(title: string | null, ...rows: Node[]): HTMLElement {
        return h("section", {class: "group"}, title ? h("h3", {class: "group-title"}, title) : null, h("div", {class: "card"}, ...rows));
    }

    private row(label: string, desc: string | null, control: Node | null, extraClass = ""): HTMLElement {
        return h(
            "div",
            {class: `row ${extraClass}`.trim()},
            h("div", {class: "row-text"}, h("div", {class: "row-label"}, label), desc ? h("div", {class: "row-desc"}, desc) : null),
            control ? h("div", {class: "row-control"}, control) : null,
        );
    }

    private toggle(key: string, checked: boolean, onChange: (v: boolean) => void, disabled = false): HTMLElement {
        const input = h("input", {type: "checkbox", role: "switch", "data-key": key, checked, disabled}) as HTMLInputElement;
        input.addEventListener("change", () => onChange(input.checked));
        return h("label", {class: "switch"}, input, h("span"));
    }

    private segmented<T extends string>(key: string, options: Array<[T, string]>, current: T, onChange: (v: T) => void): HTMLElement {
        return h(
            "div",
            {class: "segmented", role: "radiogroup"},
            ...options.map(([value, label]) =>
                h(
                    "button",
                    {
                        role: "radio",
                        "aria-checked": String(value === current),
                        "data-key": `${key}:${value}`,
                        on: {click: () => value !== current && onChange(value)},
                    },
                    label,
                ),
            ),
        );
    }

    private select(key: string, options: Array<[string, string]>, current: string, onChange: (v: string) => void, disabled = false): HTMLElement {
        return h(
            "select",
            {class: "select", "data-key": key, disabled, on: {change: (e: Event) => onChange((e.target as HTMLSelectElement).value)}},
            ...options.map(([value, label]) => h("option", {value, selected: value === current}, label)),
        );
    }

    private keys(text: string): string {
        return platformKeys(text, this.info?.platform ?? "");
    }

    private note(text: string, warn = false): HTMLElement {
        return h("div", {class: `note ${warn ? "warn" : ""}`}, icon(warn ? "warning" : "info"), h("div", null, text));
    }

    // ------------------------------------------------------------------ pages

    private activeMode(): "light" | "dark" {
        const t = this.prefs.appearance.theme;
        if (t === "system") return this.systemDark ? "dark" : "light";
        return THEMES[t].mode;
    }

    private themeCard(id: ThemeId, selected: boolean, onPick: () => void): HTMLElement {
        const t = THEMES[id].tokens;
        const mini = h(
            "div",
            {
                class: "mini",
                style: {
                    "--m-chrome": t.chrome,
                    "--m-sidebar": t.sidebar,
                    "--m-list": t.list,
                    "--m-unread": t.listUnread,
                    "--m-reader": t.reader,
                    "--m-text": t.text,
                    "--m-border": t.borderWeak,
                    "--m-accent": t.accent,
                },
            },
            h("div", {class: "mini-side"}, h("i"), h("i"), h("i"), h("i")),
            h(
                "div",
                {class: "mini-list"},
                h("div", {class: "mini-item sel"}, h("i"), h("i")),
                h("div", {class: "mini-item unread"}, h("i"), h("i")),
                h("div", {class: "mini-item"}, h("i"), h("i")),
            ),
            h("div", {class: "mini-read"}, h("i"), h("i"), h("i"), h("i", {style: {width: "70%"}})),
        );
        return h(
            "button",
            {class: "theme-card", role: "radio", "aria-checked": String(selected), "data-key": `theme:${id}`, on: {click: onPick}},
            mini,
            h("div", {class: "tc-meta"}, h("div", {class: "tc-name"}, THEMES[id].name), h("div", {class: "tc-desc"}, THEMES[id].mode === "dark" ? "Dark" : "Light")),
        );
    }

    private appearance(): Node[] {
        const a = this.prefs.appearance;
        const mode: "system" | "light" | "dark" = a.theme === "system" ? "system" : THEMES[a.theme].mode;
        const lights = THEME_IDS.filter((id) => THEMES[id].mode === "light");
        const darks = THEME_IDS.filter((id) => THEMES[id].mode === "dark");

        const pickTheme = (id: ThemeId) => {
            const isDark = THEMES[id].mode === "dark";
            const patch: DeepPartial<Prefs["appearance"]> = isDark ? {darkTheme: id} : {lightTheme: id};
            if (a.theme !== "system") patch.theme = id;
            void this.set({appearance: patch});
        };

        const activeMode = this.activeMode();
        const swatches = h(
            "div",
            {class: "swatches", role: "radiogroup", "aria-label": "Accent colour"},
            ...ACCENT_PRESETS.map((p) => {
                const value = p.light ? `preset:${p.name}` : null;
                const checked = a.accent === value;
                return h("button", {
                    class: `swatch ${p.light ? "" : "default"}`,
                    role: "radio",
                    title: p.name,
                    "aria-label": p.name,
                    "aria-checked": String(checked),
                    "data-key": `accent:${p.name}`,
                    style: p.light ? {background: activeMode === "dark" ? p.dark : p.light} : {},
                    on: {click: () => void this.set({appearance: {accent: value}})},
                });
            }),
        );
        const custom = h("input", {
            type: "color",
            class: "color-input",
            title: "Custom accent colour",
            "aria-label": "Custom accent colour",
            "data-key": "accent:custom",
            value: a.accent && a.accent.startsWith("#") ? a.accent : "#7a5af0",
        }) as HTMLInputElement;
        custom.addEventListener("change", () => void this.set({appearance: {accent: custom.value}}));

        const scale = h("input", {type: "range", min: "80", max: "150", step: "5", value: String(Math.round(a.uiScale * 100)), "data-key": "scale"}) as HTMLInputElement;
        const scaleLabel = h("span", {class: "mono", style: {width: "44px", "text-align": "right"}}, `${Math.round(a.uiScale * 100)}%`);
        scale.addEventListener("input", () => (scaleLabel.textContent = `${scale.value}%`));
        scale.addEventListener("change", () => void this.set({appearance: {uiScale: Number(scale.value) / 100}}));

        return [
            ...this.header("Appearance", "Calyx restyles Proton Mail using Proton's own theming variables, so every Proton feature keeps working. Changes apply instantly."),
            this.group(
                "Theme",
                this.row(
                    "Mode",
                    "Follow your system's light/dark setting, or keep one fixed.",
                    this.segmented("mode", [["system", "System"], ["light", "Light"], ["dark", "Dark"]], mode, (m) =>
                        void this.set({appearance: {theme: m === "system" ? "system" : m === "light" ? a.lightTheme : a.darkTheme}}),
                    ),
                ),
                h("div", {class: "row stack"}, h("div", {class: "row-label"}, "Light theme"), h("div", {class: "theme-grid", style: {padding: "4px 0 0"}}, ...lights.map((id) => this.themeCard(id, a.lightTheme === id, () => pickTheme(id))))),
                h("div", {class: "row stack"}, h("div", {class: "row-label"}, "Dark theme"), h("div", {class: "theme-grid", style: {padding: "4px 0 0"}}, ...darks.map((id) => this.themeCard(id, a.darkTheme === id, () => pickTheme(id))))),
            ),
            this.group(
                "Colour & size",
                this.row("Accent colour", "Used for selection, links, buttons and focus. Presets adapt to light and dark.", h("div", {class: "swatches"}, swatches, custom)),
                this.row("Interface size", this.keys("Scales the whole mailbox interface. Also Ctrl + / Ctrl − / Ctrl 0."), h("div", {class: "row-control"}, scale, scaleLabel)),
                this.row("Reduce motion", "Turn off animations and transitions.", this.toggle("reduce-motion", a.reduceMotion, (v) => void this.set({appearance: {reduceMotion: v}}))),
            ),
            this.note("Tip: if you use a dark Calyx theme, also choose a dark theme in Proton's own Settings → Appearance so Proton can adapt e-mail content for dark mode. Calyx never alters message contents itself."),
        ];
    }

    private mailbox(): Node[] {
        const a = this.prefs.appearance;
        const l = this.prefs.layout;
        const mac = this.info.platform === "darwin";
        return [
            ...this.header("Mailbox layout", "Fine-tune how the folder sidebar, message list and reading pane look. Column/row layout and conversation grouping are Proton settings and stay in Proton's Settings → Appearance."),
            this.group(
                "Layout",
                this.row("Folder sidebar", this.keys("Hide the folder sidebar to give the list and reading pane more room. Ctrl+Shift+B."), this.toggle("sidebar", !l.sidebarCollapsed, (v) => void this.set({layout: {sidebarCollapsed: !v}}))),
                this.row("Reading width", "Maximum width of the message reading area on wide screens.", this.segmented("reading", [["narrow", "Narrow"], ["comfortable", "Comfortable"], ["full", "Full"]], l.readingWidth, (v) => void this.set({layout: {readingWidth: v}}))),
                this.row("Density", "Spacing of folders and messages.", this.segmented("density", [["compact", "Compact"], ["comfortable", "Comfortable"], ["spacious", "Spacious"]], a.density, (v) => void this.set({appearance: {density: v}}))),
            ),
            this.group(
                "Message list",
                this.row("Selected message", "How the open message is highlighted.", this.segmented("selection", [["tint", "Tinted"], ["fill", "Filled"], ["outline", "Outline"]], a.selectionStyle, (v) => void this.set({appearance: {selectionStyle: v}}))),
                this.row("Unread messages", "How unread messages stand out.", this.segmented("unread", [["bold", "Bold"], ["accent", "Accent bar"], ["tint", "Tinted"]], a.unreadStyle, (v) => void this.set({appearance: {unreadStyle: v}}))),
                this.row("Read messages", "Soften messages you have already read.", this.segmented("read", [["muted", "Muted"], ["plain", "Plain"]], a.readStyle, (v) => void this.set({appearance: {readStyle: v}}))),
            ),
            this.group(
                "Mailbox extras",
                this.row(
                    "Dates in the message list",
                    "Show the actual date instead of “Yesterday” or the day of the week. Today's messages keep their time. Works when Proton is set to English.",
                    this.segmented("list-dates", [["actual", "Actual dates"], ["proton", "Proton style"]], l.listDates, (v) => void this.set({layout: {listDates: v}})),
                ),
                ...(mac ? [] : [this.row("Labels before folders", "In the folder sidebar, show Labels and then Folders right below Starred.", this.toggle("labels-first", l.labelsFirst, (v) => void this.set({layout: {labelsFirst: v}})))]),
                this.row(
                    "Open messages in a window",
                    "Double-click a message in the list to open it in a window of its own. Each window runs its own copy of Proton (about 200–300 MB while open).",
                    this.toggle("dblclick", l.doubleClickWindow, (v) => void this.set({layout: {doubleClickWindow: v}})),
                ),
                ...(mac
                    ? []
                    : [
                          this.row(
                              "Wider column separator",
                              "Drag the line between the message list and the reading pane further in both directions than Proton allows. Double-click the line to go back to Proton's width.",
                              this.toggle("wide-resize", l.wideResize, (v) => void this.set({layout: {wideResize: v, listRatio: v ? l.listRatio : null}})),
                          ),
                          this.row("Hide upgrade offers", "Hide Proton's upgrade and offer button in the top bar.", this.toggle("hide-upsell", l.hideUpsell, (v) => void this.set({layout: {hideUpsell: v}}))),
                      ]),
            ),
            this.group(
                "Writing",
                this.row(
                    "Pasted text",
                    "Text you paste into an e-mail: in your font and size (keeping bold, lists and links), as plain text in your font and size, or exactly as copied. Pictures are pasted as usual.",
                    this.segmented("paste", [["font", "My font"], ["plain", "Plain text"], ["original", "As copied"]], this.prefs.composer.paste, (v) => void this.set({composer: {paste: v}})),
                ),
                this.row(
                    "Font",
                    "For pasted text. The font you type in is set in Proton's Settings → Messages and composing.",
                    this.select("paste-font", PASTE_FONTS.map((f) => [f.id, f.label]), this.prefs.composer.pasteFont, (v) => void this.set({composer: {pasteFont: v}}), this.prefs.composer.paste === "original"),
                ),
                this.row(
                    "Size",
                    null,
                    this.select("paste-size", PASTE_SIZES.map((n) => [String(n), `${n} px`]), String(this.prefs.composer.pasteSize), (v) => void this.set({composer: {pasteSize: Number(v)}}), this.prefs.composer.paste === "original"),
                ),
            ),
            this.group(
                "Proton settings",
                this.row(
                    "Proton Mail settings",
                    "Filters, signatures, addresses, your account and other Proton settings. Opens in your web browser; you may need to sign in there.",
                    h("button", {class: "btn", on: {click: () => void action("open-proton-settings")}}, "Open in browser"),
                ),
            ),
            this.group(
                "Compatibility",
                this.row(
                    "Layout refinements",
                    "Spacing, shape and typography polish on top of the colour theme. If a Proton update changes its layout, Calyx turns this off automatically and keeps colour-only styling.",
                    this.toggle("refinements", a.refinements, (v) => void this.set({appearance: {refinements: v}})),
                ),
                this.row(
                    "Safe mode",
                    this.keys("Show Proton's standard interface with no Calyx styling — use this if anything ever looks wrong. Ctrl+Alt+Shift+S."),
                    h("button", {class: "btn", on: {click: () => void action(this.info.safeMode ? "exit-safe-mode" : "enter-safe-mode").then(() => this.open())}}, this.info.safeMode ? "Leave safe mode" : "Enter safe mode"),
                ),
            ),
        ];
    }

    private notifications(): Node[] {
        const n = this.prefs.notifications;
        return [
            ...this.header("Notifications", "Desktop notifications come from Proton itself while Calyx is open. Calyx never downloads mail in the background to create notifications."),
            this.group(
                null,
                this.row("Desktop notifications", "Allow Proton to show system notifications for new mail. Also enable them in Proton's Settings → Messages if prompted.", this.toggle("notif", n.enabled, (v) => void this.set({notifications: {enabled: v}}))),
                this.row("Unread badge", "Show the unread count on the taskbar / launcher icon.", this.toggle("badge", n.unreadBadge, (v) => void this.set({notifications: {unreadBadge: v}}))),
            ),
            this.note("To keep receiving notifications with the window closed, enable “Keep running in the tray when closed” under Window & startup."),
        ];
    }

    private windowPage(): Node[] {
        const t = this.prefs.tray;
        const linux = this.info.platform === "linux";
        const mac = this.info.platform === "darwin";
        return [
            ...this.header("Window & startup", "Desktop integration. Calyx runs no background services of its own."),
            mac
                ? this.group(
                      "Menu bar",
                      this.row("Show icon in the menu bar", "Quick access to Calyx from the menu bar.", this.toggle("tray", t.enabled, (v) => void this.set({tray: {enabled: v}}))),
                      this.row("Closing the window", "Calyx keeps running in the Dock when you close its window, like Mail. Quit with ⌘Q.", null),
                      this.row("Minimise to the menu bar", "Minimising hides the window instead of putting it in the Dock; click the menu-bar icon or the Dock icon to bring it back.", this.toggle("min-tray", t.minimizeToTray, (v) => void this.set({tray: {minimizeToTray: v}}), !t.enabled)),
                  )
                : this.group(
                      "Tray",
                      this.row("Show tray icon", "Quick access to Calyx from the system tray.", this.toggle("tray", t.enabled, (v) => void this.set({tray: {enabled: v}}))),
                      this.row("Keep running in the tray when closed", "Closing the window keeps Calyx running instead of quitting.", this.toggle("close-tray", t.closeToTray, (v) => void this.set({tray: {closeToTray: v}}), !t.enabled)),
                      this.row(
                          "Keep the taskbar icon",
                          "When closed to the tray, Calyx stays on the taskbar (minimised) so you can see it is running and click it to come back. Off: the window hides completely.",
                          this.toggle("keep-taskbar", t.keepTaskbarIcon, (v) => void this.set({tray: {keepTaskbarIcon: v}}), !t.enabled || !t.closeToTray),
                      ),
                      this.row("Minimise to the tray", "Minimising hides the window from the taskbar; click the tray icon to bring it back.", this.toggle("min-tray", t.minimizeToTray, (v) => void this.set({tray: {minimizeToTray: v}}), !t.enabled)),
                  ),
            this.shortcutsGroup(),
            this.info.platform === "win32" ? this.windowsGroup() : h("span"),
            this.group(
                "Startup",
                this.row("Launch at login", this.info.packaged ? "Start Calyx when you sign in to your computer." : "Available in the installed app only.", this.toggle("login", this.prefs.startup.launchAtLogin, (v) => void this.set({startup: {launchAtLogin: v}}), !this.info.packaged)),
                this.row(mac ? "Start hidden" : "Start hidden in the tray", mac ? "When launched at login, start without showing the window." : "When launched at login, start minimised to the tray.", this.toggle("start-min", t.startMinimized, (v) => void this.set({tray: {startMinimized: v}}), !t.enabled)),
            ),
            linux
                ? this.group(
                      "Linux",
                      this.row("Use the native window frame", "Use your window manager's decorations instead of the integrated title bar (useful on some Wayland compositors). Restart required.", this.toggle("native-frame", this.prefs.window.nativeFrame, (v) => void this.set({window: {nativeFrame: v}}))),
                  )
                : h("span"),
        ];
    }

    private windowsGroup(): HTMLElement {
        const w = this.prefs.windows;
        const can = this.info.windowsEntries;
        return this.group(
            "Sending from other apps",
            this.row(
                "“Send with Calyx” in the right-click menu",
                "Right-click files in Windows and start a new message with them attached (on Windows 11 under “Show more options”). Dropping files on the Calyx desktop icon or anywhere on the mailbox does the same.",
                this.toggle("win-send", w.sendMenu, (v) => void this.set({windows: {sendMenu: v}}), !can),
            ),
            this.row(
                "Offer Calyx for email links",
                "Lists Calyx among the email apps you can choose in Windows. Clicking an email address then opens a new message here.",
                this.toggle("win-mailto", w.mailLinks, (v) => void this.set({windows: {mailLinks: v}}), !can),
            ),
            this.row(
                "Make Calyx your email app",
                "Windows only lets you choose this yourself: set Calyx for MAILTO on the page that opens.",
                h("button", {class: "btn", "data-key": "win-defaults", disabled: !can || !w.mailLinks, on: {click: () => void action("open-default-apps")}}, "Open Windows settings"),
            ),
            this.note(can ? "Calyx only prepares the message. Nothing is sent until you press Send." : "Available in the installed Windows app only."),
        );
    }

    private shortcutsGroup(): HTMLElement {
        const s = this.shortcuts;
        if (!s) {
            void invoke<ShortcutStatus>("shortcuts:status").then((r) => {
                this.shortcuts = r;
                if (this.section === "window") this.renderPage(true);
            });
            return this.group("Shortcuts", this.row("Checking shortcuts…", null, null));
        }
        const win = s.platform === "win32";
        if (s.platform === "darwin") {
            return this.group(
                "Dock & Applications",
                this.row("Applications folder", "Drag Calyx from the opened disk image into Applications to install it.", null),
                this.row("Dock", "While Calyx is open, Control-click its Dock icon and choose Options → Keep in Dock.", null),
            );
        }
        const change = (kind: ShortcutKind, on: boolean) =>
            void invoke<ShortcutStatus>("shortcuts:set", kind, on)
                .then((r) => {
                    this.shortcuts = r;
                    this.shortcutError = null;
                })
                .catch((e: Error) => {
                    this.shortcutError = e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
                })
                .finally(() => this.renderPage(true));
        const btn = (kind: ShortcutKind, present: boolean) =>
            h("button", {class: "btn", "data-key": `sc-${kind}`, disabled: !s.canManage, on: {click: () => change(kind, !present)}}, present ? "Remove" : "Add");
        const launcherLabel = win ? "Start menu shortcut" : "Application launcher entry";
        const launcherDesc = s.launcherManagedBySystem
            ? "Installed by the Calyx package and managed by your package manager."
            : win
              ? "Shows Calyx in the Start menu and Windows search."
              : "Shows Calyx in your launcher (for example Omarchy's app menu).";
        return this.group(
            "Shortcuts",
            this.row("Desktop shortcut", s.desktop ? "A Calyx icon is on your desktop." : "No Calyx icon on your desktop.", btn("desktop", s.desktop)),
            this.row(launcherLabel, launcherDesc, s.launcherManagedBySystem ? h("span", {class: "row-desc"}, "Installed") : btn("launcher", s.launcher)),
            win
                ? this.row("Taskbar", "Windows only lets you pin apps yourself: right-click the Calyx button on the taskbar while Calyx is open and choose Pin to taskbar.", null)
                : this.row("Dock / panel", "Pin Calyx from your desktop environment's launcher if it supports pinning.", null),
            !s.canManage ? this.note("Shortcuts can be managed in the installed app only (this is a development build).") : h("span"),
            this.shortcutError ? this.note(this.shortcutError, true) : h("span"),
        );
    }

    private downloads(): Node[] {
        const d = this.prefs.downloads;
        return [
            ...this.header(
                "Attachments",
                "Attachments are fetched from Proton only when you open or download them, and decrypted by Proton's own code. Calyx keeps no copy of them.",
            ),
            this.group(
                "Preview",
                this.row(
                    "Open attachments in the Calyx viewer",
                    "Clicking an attachment in an open e-mail shows it in its own window, held in memory only, without saving a file. Turn off to use Proton's built-in preview.",
                    this.toggle("att-click", this.prefs.attachments.openOnClick, (v) => void this.set({attachments: {openOnClick: v}})),
                ),
                this.row(
                    "Proton's Download buttons open the viewer too",
                    "Off: Proton's Download buttons save the file, as below. On: they open the viewer first, and you save from there.",
                    this.toggle("att-dl", this.prefs.attachments.downloadsOpenViewer, (v) => void this.set({attachments: {downloadsOpenViewer: v}})),
                ),
                this.row(
                    "In message windows",
                    "When a message is open in a window of its own (double-click in the list), clicking an attachment either opens the viewer or saves the file.",
                    this.segmented("att-msgwin", [["viewer", "Open in viewer"], ["download", "Download"]], this.prefs.attachments.messageWindows, (v) => void this.set({attachments: {messageWindows: v}})),
                ),
                this.note(
                    "The viewer shows PDF, Word, Excel, PowerPoint, images, text, CSV, audio, video, HTML (without scripts or remote content) and archive listings, all on this device. Nothing is sent anywhere, macros and scripts never run, and closing the viewer releases the file. Other formats can be downloaded or opened in another app.",
                ),
            ),
            this.group(
                "Saving",
                this.row("When saving an attachment", null, this.segmented("dl-mode", [["ask", "Ask where to save"], ["folder", "Save to folder"]], d.mode, (v) => void this.set({downloads: {mode: v}}))),
                this.row(
                    "Download folder",
                    d.folder || "System Downloads folder",
                    h(
                        "div",
                        {class: "row-control"},
                        h("button", {class: "btn", on: {click: () => void action("choose-download-folder").then(() => this.open())}}, icon("folder"), "Choose…"),
                        h("button", {class: "btn ghost", on: {click: () => void action("open-download-folder")}}, "Open"),
                    ),
                ),
            ),
        ];
    }

    // ------------------------------------------------------------------ storage

    private storage(): Node[] {
        const s = this.prefs.storage;
        const container = h("div", null, h("div", {class: "card meter-wrap"}, h("div", {class: "row-desc"}, "Measuring…")));
        const refresh = async (clear?: "cache" | "temp" | "search" | "logs" | "previews") => {
            if (this.storageBusy) return;
            this.storageBusy = true;
            try {
                this.storageReport = clear ? await invoke<StorageReport>("storage:clear", clear) : await invoke<StorageReport>("storage:report");
            } finally {
                this.storageBusy = false;
            }
            container.replaceChildren(this.storageMeter(this.storageReport, refresh));
        };
        if (this.storageReport) container.replaceChildren(this.storageMeter(this.storageReport, refresh));
        void refresh();

        const presets = h(
            "div",
            {class: "chips", role: "radiogroup", "aria-label": "Storage allowance"},
            ...STORAGE_ALLOWANCE_PRESETS_MB.map((mb) =>
                h(
                    "button",
                    {class: "chip", role: "radio", "aria-checked": String(s.allowanceMB === mb), "data-key": `allow:${mb}`, on: {click: () => void this.set({storage: {allowanceMB: mb}})}},
                    mb >= 1024 ? `${mb / 1024} GB` : `${mb} MB`,
                ),
            ),
        );
        const customInput = h("input", {
            class: "text-input",
            type: "number",
            min: "50",
            max: "20480",
            step: "10",
            style: {width: "96px"},
            "aria-label": "Custom allowance in MB",
            "data-key": "allow:custom",
            value: (STORAGE_ALLOWANCE_PRESETS_MB as readonly number[]).includes(s.allowanceMB) ? "" : String(s.allowanceMB),
            placeholder: "Custom",
        }) as HTMLInputElement;
        customInput.addEventListener("change", () => {
            const v = Number(customInput.value);
            if (Number.isFinite(v) && v >= 50) void this.set({storage: {allowanceMB: Math.round(v)}});
        });

        return [
            ...this.header("Storage", "Calyx keeps no mailbox archive. Local data is limited to Proton's sign-in session, settings, and a small browser cache that makes Proton load faster."),
            h("section", {class: "group"}, h("h3", {class: "group-title"}, "Usage"), container),
            this.group(
                "Allowance",
                this.row("Storage allowance", "Target ceiling for Calyx's application data. Installation files and your downloads are not counted.", h("div", {class: "row-control"}, presets, customInput, h("span", {class: "row-desc"}, "MB"))),
                this.row("Automatic cleanup", "When usage exceeds the allowance, clear caches automatically (never your sign-in or settings).", this.toggle("auto-clean", s.autoCleanup, (v) => void this.set({storage: {autoCleanup: v}}))),
            ),
            this.group(
                "Proton message-content search",
                this.row(
                    "Allow a local content-search index",
                    "Proton can optionally index decrypted message contents on this device to search inside messages. It is off by default and can use hundreds of MB. Turn it on here only if you also enable it in Proton's Settings → Messages → Search message content.",
                    this.toggle("allow-es", s.allowSearchIndex, (v) => void this.set({storage: {allowSearchIndex: v}})),
                ),
            ),
            this.note(
                "Chromium cannot enforce a single hard cap across all storage types. Calyx caps the HTTP cache at startup, monitors the total every 15 minutes, cleans caches automatically when needed and tells you if the allowance still cannot be met. Changes to the allowance resize the cache cap on next start.",
            ),
        ];
    }

    private storageMeter(r: StorageReport, refresh: (k?: "cache" | "temp" | "search" | "logs" | "previews") => Promise<void>): Node {
        const b = r.breakdown;
        const siteData = b.siteDataLocalStorage + b.siteDataSessionStorage + b.siteDataCookies + b.serviceWorker;
        const segments: Array<[string, number, string]> = [
            ["Browser cache", b.httpCache, "var(--c-accent)"],
            ["Engine caches (code, GPU)", b.codeCache + b.gpuCache, "color-mix(in oklab, var(--c-accent) 55%, var(--c-reader))"],
            ["Proton databases (IndexedDB)", b.siteDataIndexedDb, "var(--c-info)"],
            ["Sign-in & site data", siteData, "var(--c-success)"],
            ["Temporary & crash files", b.temp + b.crashReports + b.previewTemp, "var(--c-warning)"],
            ["Logs & settings", b.logs + b.preferences, "var(--c-text-hint)"],
            ["Other engine files", b.other, "var(--c-strong)"],
        ];
        const scale = Math.max(r.total, r.allowanceBytes);
        const meter = h(
            "div",
            {class: `meter ${r.overAllowance ? "over" : ""}`, role: "img", "aria-label": `${formatBytes(r.total)} of ${formatBytes(r.allowanceBytes)} used`},
            ...segments.map(([, v, c]) => h("span", {style: {width: `${(v / scale) * 100}%`, background: c}})),
        );
        const legend = h(
            "div",
            {class: "legend"},
            ...segments.map(([name, v, c]) => h("div", {class: "legend-row"}, h("span", {class: "dot", style: {background: c}}), h("span", {class: "name"}, name), h("span", {class: "val"}, formatBytes(v)))),
        );
        const pct = Math.round((r.total / r.allowanceBytes) * 100);
        const busy = (btn: HTMLButtonElement, kind: "cache" | "temp" | "search" | "logs" | "previews") => {
            btn.disabled = true;
            void refresh(kind);
        };
        const searchState = r.searchIndexPresent
            ? this.prefs.storage.allowSearchIndex
                ? this.note(`Proton's content-search index is present on this device (${r.searchIndexDatabases} database${r.searchIndexDatabases === 1 ? "" : "s"}). It is included in “Proton databases”.`)
                : this.note("Proton's content-search index is present but not allowed in Calyx. Turn off “Search message content” in Proton's Settings → Messages, then clear it below.", true)
            : null;

        const btn = (label: string, kind: "cache" | "temp" | "search" | "logs" | "previews", cls = "btn") => {
            const b2 = h("button", {class: cls}, label) as HTMLButtonElement;
            b2.addEventListener("click", () => {
                if (kind === "search" && !confirm("Clear Proton's local databases (search index and offline data) for mail.proton.me? Your mailbox on Proton's servers is not affected. You may be asked to sign in again.")) return;
                busy(b2, kind);
            });
            return b2;
        };

        return h(
            "div",
            null,
            h(
                "div",
                {class: "card meter-wrap"},
                h(
                    "div",
                    {class: "meter-head"},
                    h("div", {class: "meter-value"}, formatBytes(r.total), h("small", null, `  of ${formatBytes(r.allowanceBytes)} allowance · ${pct}%`)),
                    h("button", {class: "btn ghost", on: {click: () => void refresh()}}, "Refresh"),
                ),
                meter,
                legend,
            ),
            searchState ? h("div", {style: {marginTop: "12px"}}, searchState) : null,
            h(
                "div",
                {class: "card", style: {marginTop: "12px"}},
                this.row("Browser cache", `Proton's web assets kept to load faster. Capped at ${formatBytes(r.httpCacheBudgetBytes)}.`, btn("Clear cache", "cache")),
                this.row("Temporary files", "Crash dumps and graphics/code caches (cleared fully on next start).", btn("Clear", "temp")),
                this.row(
                    "Attachment previews",
                    `${r.previews.openViewers === 0 ? "No viewer open" : `${r.previews.openViewers} viewer${r.previews.openViewers === 1 ? "" : "s"} open, ${formatBytes(r.previews.inMemoryBytes)} in memory`}. Temporary copies on disk: ${formatBytes(b.previewTemp)} (only made for "Open in another app"; deleted when the viewer closes, at quit and at the next start).`,
                    btn("Clear", "previews"),
                ),
                this.row("Proton local databases", "Optional search index and offline data stored by Proton in this app.", btn("Clear", "search", "btn danger")),
                this.row("Logs", "Small local diagnostic log (no message content, no addresses).", btn("Clear", "logs")),
                this.row("Reset application data", "Sign out, clear everything and restore defaults.", h("button", {class: "btn danger", on: {click: () => void action("reset-app-data")}}, "Reset…")),
            ),
            h(
                "div",
                {class: "card", style: {marginTop: "12px"}},
                h(
                    "dl",
                    {class: "kv"},
                    h("dt", null, "Data folder"),
                    h("dd", {class: "mono"}, r.dataDir),
                    h("dt", null, "Installation"),
                    h("dd", null, `${formatBytes(r.installSize)} — not counted towards the allowance`),
                    h("dt", null, "Last measured"),
                    h("dd", null, new Date(r.measuredAt).toLocaleTimeString()),
                ),
                h("div", {class: "row"}, h("div", {class: "row-text"}), h("button", {class: "btn ghost", on: {click: () => void action("open-data-folder")}}, icon("folder"), "Open data folder")),
            ),
        );
    }

    // ------------------------------------------------------------------ privacy

    private privacy(): Node[] {
        const p = this.prefs.privacy;
        const linux = this.info.platform === "linux";
        const mac = this.info.platform === "darwin";
        const diag = h("div", {class: "card"}, h("div", {class: "row-desc", style: {padding: "16px"}}, "Loading…"));
        void invoke<NetworkDiagnostics>("diag:network").then((d) => {
            diag.replaceChildren(
                h(
                    "dl",
                    {class: "kv"},
                    h("dt", null, "Telemetry blocked"),
                    h("dd", null, `${d.blockedTelemetry} request${d.blockedTelemetry === 1 ? "" : "s"}`),
                    h("dt", null, "AI assistant blocked"),
                    h("dd", null, `${d.blockedAi} request${d.blockedAi === 1 ? "" : "s"}`),
                    h("dt", null, "Third-party blocked"),
                    h("dd", null, d.blockedThirdParty.length ? d.blockedThirdParty.map((x) => `${x.host} (${x.count})`).join(", ") : "None"),
                    h("dt", null, "Remote image hosts"),
                    h("dd", null, `${d.allowedRemoteImageHosts} (only when Proton loads remote content)`),
                    h("dt", null, "Since"),
                    h("dd", null, new Date(d.since).toLocaleString()),
                ),
            );
        });
        return [
            ...this.header("Privacy & security", "Calyx talks only to Proton. It contains no analytics, no telemetry, no crash reporting and no AI, and it never runs its own code inside the Proton page."),
            this.group(
                "Network",
                this.row("Block Proton diagnostics", "Block Proton's usage-statistics and crash-report endpoints. Mail is unaffected. Bug reports you send yourself still work.", this.toggle("block-telemetry", p.blockProtonTelemetry, (v) => void this.set({privacy: {blockProtonTelemetry: v}}))),
                this.row(
                    "Hide Proton's AI assistant",
                    "Hide Lumo buttons and panels and block lumo.proton.me. Calyx itself contains no AI. Turn off to use Proton's AI features.",
                    this.toggle("hide-ai", p.hideProtonAi, (v) => void this.set({privacy: {hideProtonAi: v}})),
                ),
                this.row("Block third-party resources", "Block scripts, styles, fonts and frames from non-Proton hosts. Remote images in e-mails still follow Proton's own remote-content setting.", this.toggle("block-3p", p.blockThirdPartyRequests, (v) => void this.set({privacy: {blockThirdPartyRequests: v}}))),
            ),
            this.group(
                "Session",
                this.row("Sign out when Calyx quits", "Clear the Proton session and site data every time you quit. You will sign in (and complete 2FA) on each start.", this.toggle("clear-exit", this.prefs.storage.clearSessionOnExit, (v) => void this.set({storage: {clearSessionOnExit: v}}))),
                this.row(
                    "Spell checking",
                    linux ? "On Linux, dictionaries are downloaded once from Google's servers (no text is sent). Off by default." : "Uses the operating system's spell checker. Nothing is sent over the network.",
                    this.toggle("spell", p.spellcheck, (v) => void this.set({privacy: {spellcheck: v}})),
                ),
                mac
                    ? h("span")
                    : this.row(
                          "Spelling languages",
                          "English is always checked. Suggestions and “Add to dictionary” are in the right-click menu, where languages can also be switched." + (linux ? " Each added language downloads its dictionary once." : ""),
                          h(
                              "div",
                              {class: "segmented"},
                              ...SPELL_LANGUAGES.map((l) => {
                                  const chosen = p.spellLanguages;
                                  const on = chosen.includes(l.id);
                                  return h(
                                      "button",
                                      {
                                          role: "checkbox",
                                          "aria-checked": String(on),
                                          "data-key": `spell:${l.id}`,
                                          title: l.id === "en" ? "Always on" : "",
                                          disabled: !p.spellcheck,
                                          on: {click: () => l.id !== "en" && void this.set({privacy: {spellLanguages: on ? chosen.filter((x) => x !== l.id) : [...chosen, l.id]}})},
                                      },
                                      l.label,
                                  );
                              }),
                          ),
                      ),
                this.row("Show where links lead", "When the pointer is over a link to a website, its full address appears in the lower left corner before you click.", this.toggle("link-hints", p.linkHints, (v) => void this.set({privacy: {linkHints: v}}))),
            ),
            h("section", {class: "group"}, h("h3", {class: "group-title"}, "This session"), diag),
            this.group(
                "Protections always on",
                h(
                    "ul",
                    {class: "bullet-list"},
                    h("li", null, "Proton's own authentication, end-to-end encryption, HTML sanitisation and remote-content protection are used unchanged."),
                    h("li", null, "The Proton page runs sandboxed with context isolation, no Node.js and no preload script; Calyx only adds CSS."),
                    h("li", null, "Navigation is restricted to mail.proton.me, account.proton.me and verify.proton.me; other links open in your default browser."),
                    h("li", null, "Camera, microphone, location and device access are denied. Cookies are encrypted with the OS keyring (Windows DPAPI, macOS Keychain or Linux Secret Service)."),
                    h("li", null, "Crash dumps are never uploaded and are deleted at every start."),
                ),
            ),
        ];
    }

    // ------------------------------------------------------------------ about

    /** Collapsible full GPL text, loaded from the copy shipped inside the app on first open. */
    private licenceText(): HTMLElement {
        const pre = h("pre", {class: "licence-text"}, "Loading…");
        let loaded = false;
        const details: HTMLDetailsElement = h(
            "details",
            {
                class: "licence",
                on: {
                    toggle: () => {
                        if (!details.open || loaded) return;
                        loaded = true;
                        void invoke<string>("app:licence").then((text) => {
                            pre.textContent = text || `The licence text is not included in this build. Read it at ${REPO_URL}/blob/main/LICENSE`;
                        });
                    },
                },
            },
            h("summary", null, "Full licence text (GNU General Public License v3)"),
            pre,
        );
        return details;
    }

    private about(): Node[] {
        const i = this.info;
        const sc: Array<[string, string]> = [
            ["Settings", this.keys("Ctrl ,")],
            ["Toggle folder sidebar", this.keys("Ctrl Shift B")],
            ["Switch light / dark", this.keys("Ctrl Shift L")],
            ["Reload Proton", this.keys("Ctrl R")],
            ["Interface size", this.keys("Ctrl +  /  Ctrl −  /  Ctrl 0")],
            ["Back", this.keys("Alt ←")],
            ["Full screen", this.info?.platform === "darwin" ? "F11 or ⌃ ⌘ F" : "F11"],
            ["Safe mode", this.keys("Ctrl Alt Shift S")],
            ["Proton's own shortcuts", "Enable in Proton Settings → Shortcuts"],
        ];
        return [
            ...this.header("About Calyx", "A lightweight, privacy-first desktop interface for Proton Mail. Not affiliated with Proton AG."),
            this.group(
                null,
                h(
                    "dl",
                    {class: "kv"},
                    h("dt", null, "Version"),
                    h("dd", null, `${i.version}${i.portable ? " (portable)" : ""}${i.packaged ? "" : " (development)"}`),
                    h("dt", null, "Engine"),
                    h("dd", null, `Electron ${i.electron} · Chromium ${i.chrome}`),
                    h("dt", null, "Platform"),
                    h("dd", null, `${i.platform} ${i.arch}`),
                    h("dt", null, "Data folder"),
                    h("dd", {class: "mono"}, i.dataDir),
                    h("dt", null, "Installed in"),
                    h("dd", {class: "mono"}, i.installDir),
                ),
            ),
            this.group(
                "Updates",
                this.row(
                    "Check for updates",
                    "Asks GitHub for the newest Calyx release and, if there is one, downloads it, checks it against the published checksum and starts the installer. Only when you click; Calyx never checks in the background.",
                    h("button", {class: "btn", on: {click: () => void action("check-updates")}}, "Check now"),
                ),
                i.canInstallUpdate
                    ? this.row(
                          "Install update from file",
                          "For offline use: choose a Calyx-Setup file you downloaded yourself. If SHA256SUMS-windows.txt is in the same folder, the installer is verified first.",
                          h("button", {class: "btn", on: {click: () => void action("install-update")}}, "Choose installer…"),
                      )
                    : h("span"),
            ),
            this.group("Keyboard shortcuts", h("div", {class: "shortcuts"}, ...sc.flatMap(([a, k]) => [h("span", null, a), h("kbd", null, k)]))),
            this.group(
                "Licences",
                h(
                    "ul",
                    {class: "bullet-list"},
                    h("li", null, "Calyx is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License, version 3 or (at your option) any later version."),
                    h(
                        "li",
                        null,
                        "Calyx comes with ABSOLUTELY NO WARRANTY, to the extent permitted by law, and its authors accept no liability for its use. See sections 15 and 16 of the licence below.",
                    ),
                    h("li", null, "Architecture informed by ElectronMail (GPL-3.0, © Vladimir Yakovlev) and Proton's WebClients (GPL-3.0, © Proton AG). See NOTICE.md."),
                    h("li", null, "Inter typeface © The Inter Project Authors, SIL Open Font License 1.1."),
                    h("li", null, "Proton and Proton Mail are trademarks of Proton AG."),
                ),
                this.licenceText(),
                this.row(
                    "Source code",
                    "Calyx's complete source code is available on GitHub.",
                    h("button", {class: "btn", on: {click: () => void invoke("app:open-link", REPO_URL)}}, "Open on GitHub"),
                ),
            ),
        ];
    }
}
