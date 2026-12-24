/**
 * Application preferences: schema, defaults and sanitisation.
 *
 * Preferences contain no credentials, no mailbox data and no personal data.
 * Every value read from disk or received over IPC is passed through
 * `sanitizePrefs`, so a corrupted or hostile file can never inject arbitrary
 * values (for example CSS) into the Proton page.
 */

import {DEFAULT_DARK_THEME, DEFAULT_LIGHT_THEME, isAccentValue, isThemeId, parseHex, type ThemeId} from "./themes.js";

export type ThemeChoice = "system" | ThemeId;
export type Density = "compact" | "comfortable" | "spacious";
export type SelectionStyle = "tint" | "fill" | "outline";
export type UnreadStyle = "bold" | "accent" | "tint";
export type ReadStyle = "muted" | "plain";
export type ReadingWidth = "full" | "comfortable" | "narrow";
export type DownloadMode = "ask" | "folder";

export interface Prefs {
    version: 1;
    appearance: {
        theme: ThemeChoice;
        lightTheme: ThemeId;
        darkTheme: ThemeId;
        /** null = theme default, "#rrggbb" = custom colour, "preset:<Name>" = curated accent. */
        accent: string | null;
        density: Density;
        /** Interface zoom factor for the mailbox, 0.8–1.5. */
        uiScale: number;
        selectionStyle: SelectionStyle;
        unreadStyle: UnreadStyle;
        readStyle: ReadStyle;
        /** Layout refinements beyond colour tokens. Turned off automatically if Proton's layout changes. */
        refinements: boolean;
        reduceMotion: boolean;
    };
    layout: {
        sidebarCollapsed: boolean;
        readingWidth: ReadingWidth;
        // Mailbox extras (see mailboxExtras): dates and message windows on every platform,
        // the rest on Windows and Linux only.
        /** "actual": show real dates in the message list instead of "Yesterday" / weekday names. */
        listDates: "actual" | "proton";
        /** Folder sidebar: Labels, then Folders, right below Starred. */
        labelsFirst: boolean;
        /** Hide Proton's upgrade / offer button in the top bar. */
        hideUpsell: boolean;
        /** Double-clicking a message in the list opens it in a window of its own. */
        doubleClickWindow: boolean;
        /** Calyx handles the list / reading-pane separator with a wider range than Proton's. */
        wideResize: boolean;
        /** Message-list width as a share of the mailbox area when the wider separator is used; null = Proton's width. */
        listRatio: number | null;
    };
    notifications: {
        /** Allow Proton's own desktop notifications (Notification API). */
        enabled: boolean;
        unreadBadge: boolean;
    };
    tray: {
        enabled: boolean;
        closeToTray: boolean;
        /** Minimising the window hides it to the tray instead of the taskbar. */
        minimizeToTray: boolean;
        /** Windows/Linux: closing to the tray minimises the window, so its taskbar icon stays. */
        keepTaskbarIcon: boolean;
        startMinimized: boolean;
    };
    startup: {
        launchAtLogin: boolean;
    };
    /** Entries in Windows, installed app only (see windows-entries.ts). */
    windows: {
        /** "Send with Calyx" in Explorer's right-click menu. */
        sendMenu: boolean;
        /** Offer Calyx as an e-mail app for mailto links; the user still chooses it in Windows. */
        mailLinks: boolean;
    };
    composer: {
        /** Text pasted into an e-mail: "font" keeps bold, lists and links but uses the font and size below; "plain" drops all formatting; "original" leaves it as copied. */
        paste: "font" | "plain" | "original";
        /** Id from PASTE_FONTS. */
        pasteFont: string;
        /** Pixels, from PASTE_SIZES. */
        pasteSize: number;
    };
    attachments: {
        /** Clicking an attachment in an open e-mail opens it in the Calyx viewer. */
        openOnClick: boolean;
        /** Proton's own Download buttons also open the viewer instead of saving. */
        downloadsOpenViewer: boolean;
        /** In a message opened in its own window: "viewer" opens attachments in the Calyx viewer, "download" saves them. */
        messageWindows: "viewer" | "download";
    };
    downloads: {
        mode: DownloadMode;
        /** Absolute folder used when mode === "folder". Empty = the OS Downloads folder. */
        folder: string;
    };
    storage: {
        /** Soft allowance for mutable application data, in MB. */
        allowanceMB: number;
        autoCleanup: boolean;
        /** Whether a Proton message-content search index is expected/allowed on this device. */
        allowSearchIndex: boolean;
        /** Sign out (clear all site data) whenever the app quits. */
        clearSessionOnExit: boolean;
    };
    privacy: {
        /** Block Proton's diagnostic telemetry and crash-report endpoints. */
        blockProtonTelemetry: boolean;
        /** Block scripts/styles/fonts/frames/XHR to non-Proton hosts (remote images still follow Proton's settings). */
        blockThirdPartyRequests: boolean;
        spellcheck: boolean;
        /** Spell checker languages (ids from SPELL_LANGUAGES); English is always included. */
        spellLanguages: string[];
        /** Show where a link leads when the pointer is over it. */
        linkHints: boolean;
        /** Hide Proton's AI assistant (Lumo) entry points and block its host. Calyx itself has no AI. */
        hideProtonAi: boolean;
    };
    window: {
        bounds: {x: number; y: number; width: number; height: number} | null;
        maximized: boolean;
        /** Linux only: use the native window frame instead of the integrated title bar (restart required). */
        nativeFrame: boolean;
    };
}

export const STORAGE_ALLOWANCE_PRESETS_MB = [100, 250, 500, 1024] as const;
export const MIN_ALLOWANCE_MB = 50;
export const MAX_ALLOWANCE_MB = 20480;

/** Fonts for pasted text: the same choices as Proton's composer, with its CSS values. */
export const PASTE_FONTS = [
    {id: "helvetica", label: "Helvetica", css: "Helvetica, Arial, sans-serif"},
    {id: "arial", label: "Arial", css: "Arial, sans-serif"},
    {id: "verdana", label: "Verdana", css: "Verdana, sans-serif"},
    {id: "tahoma", label: "Tahoma", css: "Tahoma, sans-serif"},
    {id: "trebuchet", label: "Trebuchet MS", css: "Trebuchet MS, sans-serif"},
    {id: "georgia", label: "Georgia", css: "Georgia, serif"},
    {id: "times", label: "Times New Roman", css: "Times New Roman, serif"},
    {id: "monospace", label: "Monospace", css: "Menlo, Consolas, Courier New, monospace"},
    {id: "sans-serif", label: "Sans Serif", css: "sans-serif"},
    {id: "serif", label: "Serif", css: "serif"},
] as const;
export const PASTE_SIZES = [10, 12, 14, 16, 18, 20, 22, 24] as const;

/** Spell checker languages and the engine's codes for them. */
export const SPELL_LANGUAGES = [
    {id: "en", label: "English", codes: ["en-US", "en-GB"]},
    {id: "ru", label: "Russian", codes: ["ru"]},
    {id: "fr", label: "French", codes: ["fr"]},
    {id: "es", label: "Spanish", codes: ["es"]},
    {id: "de", label: "German", codes: ["de"]},
];

export const defaultPrefs = (): Prefs => ({
    version: 1,
    appearance: {
        theme: "system",
        lightTheme: DEFAULT_LIGHT_THEME,
        darkTheme: DEFAULT_DARK_THEME,
        accent: null,
        density: "comfortable",
        uiScale: 1,
        selectionStyle: "tint",
        unreadStyle: "accent",
        readStyle: "muted",
        refinements: true,
        reduceMotion: false,
    },
    layout: {
        sidebarCollapsed: false,
        readingWidth: "comfortable",
        listDates: "actual",
        labelsFirst: true,
        hideUpsell: true,
        doubleClickWindow: true,
        wideResize: true,
        listRatio: null,
    },
    notifications: {
        enabled: true,
        unreadBadge: true,
    },
    tray: {
        enabled: true,
        closeToTray: false,
        minimizeToTray: false,
        keepTaskbarIcon: true,
        startMinimized: false,
    },
    startup: {
        launchAtLogin: false,
    },
    windows: {
        sendMenu: true,
        mailLinks: true,
    },
    composer: {
        paste: "font",
        pasteFont: "helvetica",
        pasteSize: 14,
    },
    attachments: {
        openOnClick: true,
        downloadsOpenViewer: false,
        messageWindows: "viewer",
    },
    downloads: {
        mode: "ask",
        folder: "",
    },
    storage: {
        allowanceMB: 250,
        autoCleanup: true,
        allowSearchIndex: false,
        clearSessionOnExit: false,
    },
    privacy: {
        blockProtonTelemetry: true,
        blockThirdPartyRequests: true,
        spellcheck: true,
        spellLanguages: ["en"],
        linkHints: true,
        hideProtonAi: true,
    },
    window: {
        bounds: null,
        maximized: false,
        nativeFrame: false,
    },
});

type Plain = Record<string, unknown>;
const isObj = (v: unknown): v is Plain => typeof v === "object" && v !== null && !Array.isArray(v);
const bool = (v: unknown, d: boolean): boolean => (typeof v === "boolean" ? v : d);
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], d: T): T =>
    typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : d;
const num = (v: unknown, d: number, min: number, max: number): number =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d;
const section = (v: unknown): Plain => (isObj(v) ? v : {});

const sanitizeBounds = (v: unknown): Prefs["window"]["bounds"] => {
    if (!isObj(v)) return null;
    const {x, y, width, height} = v;
    if ([x, y, width, height].every((n) => typeof n === "number" && Number.isFinite(n))) {
        return {
            x: Math.round(x as number),
            y: Math.round(y as number),
            width: Math.max(480, Math.round(width as number)),
            height: Math.max(360, Math.round(height as number)),
        };
    }
    return null;
};

const sanitizeFolder = (v: unknown): string => {
    if (typeof v !== "string") return "";
    const s = v.trim();
    // Absolute paths only; no control characters.
    if (!s || /[\u0000-\u001f]/.test(s) || s.length > 1024) return "";
    if (!(/^[a-zA-Z]:[\\/]/.test(s) || s.startsWith("/"))) return "";
    return s;
};

export const sanitizePrefs = (input: unknown): Prefs => {
    const d = defaultPrefs();
    const root = section(input);
    const a = section(root["appearance"]);
    const l = section(root["layout"]);
    const n = section(root["notifications"]);
    const t = section(root["tray"]);
    const cm = section(root["composer"]);
    const s = section(root["startup"]);
    const we = section(root["windows"]);
    const dl = section(root["downloads"]);
    const at = section(root["attachments"]);
    const st = section(root["storage"]);
    const p = section(root["privacy"]);
    const w = section(root["window"]);

    const theme: ThemeChoice = a["theme"] === "system" || isThemeId(a["theme"]) ? (a["theme"] as ThemeChoice) : d.appearance.theme;
    const accent = isAccentValue(a["accent"]) ? (parseHex(a["accent"]) ? a["accent"].toLowerCase() : a["accent"]) : null;

    return {
        version: 1,
        appearance: {
            theme,
            lightTheme: isThemeId(a["lightTheme"]) ? a["lightTheme"] : d.appearance.lightTheme,
            darkTheme: isThemeId(a["darkTheme"]) ? a["darkTheme"] : d.appearance.darkTheme,
            accent,
            density: oneOf(a["density"], ["compact", "comfortable", "spacious"] as const, d.appearance.density),
            uiScale: Math.round(num(a["uiScale"], d.appearance.uiScale, 0.8, 1.5) * 100) / 100,
            selectionStyle: oneOf(a["selectionStyle"], ["tint", "fill", "outline"] as const, d.appearance.selectionStyle),
            unreadStyle: oneOf(a["unreadStyle"], ["bold", "accent", "tint"] as const, d.appearance.unreadStyle),
            readStyle: oneOf(a["readStyle"], ["muted", "plain"] as const, d.appearance.readStyle),
            refinements: bool(a["refinements"], d.appearance.refinements),
            reduceMotion: bool(a["reduceMotion"], d.appearance.reduceMotion),
        },
        layout: {
            sidebarCollapsed: bool(l["sidebarCollapsed"], d.layout.sidebarCollapsed),
            readingWidth: oneOf(l["readingWidth"], ["full", "comfortable", "narrow"] as const, d.layout.readingWidth),
            listDates: oneOf(l["listDates"], ["actual", "proton"] as const, d.layout.listDates),
            labelsFirst: bool(l["labelsFirst"], d.layout.labelsFirst),
            hideUpsell: bool(l["hideUpsell"], d.layout.hideUpsell),
            doubleClickWindow: bool(l["doubleClickWindow"], d.layout.doubleClickWindow),
            wideResize: bool(l["wideResize"], d.layout.wideResize),
            listRatio: typeof l["listRatio"] === "number" && Number.isFinite(l["listRatio"]) ? Math.round(num(l["listRatio"], 0.4, 0.1, 0.9) * 1000) / 1000 : null,
        },
        notifications: {
            enabled: bool(n["enabled"], d.notifications.enabled),
            unreadBadge: bool(n["unreadBadge"], d.notifications.unreadBadge),
        },
        tray: {
            enabled: bool(t["enabled"], d.tray.enabled),
            closeToTray: bool(t["closeToTray"], d.tray.closeToTray),
            minimizeToTray: bool(t["minimizeToTray"], d.tray.minimizeToTray),
            keepTaskbarIcon: bool(t["keepTaskbarIcon"], d.tray.keepTaskbarIcon),
            startMinimized: bool(t["startMinimized"], d.tray.startMinimized),
        },
        startup: {
            launchAtLogin: bool(s["launchAtLogin"], d.startup.launchAtLogin),
        },
        windows: {
            sendMenu: bool(we["sendMenu"], d.windows.sendMenu),
            mailLinks: bool(we["mailLinks"], d.windows.mailLinks),
        },
        composer: {
            paste: oneOf(cm["paste"], ["font", "plain", "original"] as const, d.composer.paste),
            pasteFont: PASTE_FONTS.some((f) => f.id === cm["pasteFont"]) ? (cm["pasteFont"] as string) : d.composer.pasteFont,
            pasteSize: (PASTE_SIZES as readonly number[]).includes(cm["pasteSize"] as number) ? (cm["pasteSize"] as number) : d.composer.pasteSize,
        },
        attachments: {
            openOnClick: bool(at["openOnClick"], d.attachments.openOnClick),
            downloadsOpenViewer: bool(at["downloadsOpenViewer"], d.attachments.downloadsOpenViewer),
            messageWindows: oneOf(at["messageWindows"], ["viewer", "download"] as const, d.attachments.messageWindows),
        },
        downloads: {
            mode: oneOf(dl["mode"], ["ask", "folder"] as const, d.downloads.mode),
            folder: sanitizeFolder(dl["folder"]),
        },
        storage: {
            allowanceMB: Math.round(num(st["allowanceMB"], d.storage.allowanceMB, MIN_ALLOWANCE_MB, MAX_ALLOWANCE_MB)),
            autoCleanup: bool(st["autoCleanup"], d.storage.autoCleanup),
            allowSearchIndex: bool(st["allowSearchIndex"], d.storage.allowSearchIndex),
            clearSessionOnExit: bool(st["clearSessionOnExit"], d.storage.clearSessionOnExit),
        },
        privacy: {
            blockProtonTelemetry: bool(p["blockProtonTelemetry"], d.privacy.blockProtonTelemetry),
            blockThirdPartyRequests: bool(p["blockThirdPartyRequests"], d.privacy.blockThirdPartyRequests),
            spellcheck: bool(p["spellcheck"], d.privacy.spellcheck),
            spellLanguages: SPELL_LANGUAGES.map((x) => x.id).filter((id) => id === "en" || (Array.isArray(p["spellLanguages"]) && p["spellLanguages"].includes(id))),
            linkHints: bool(p["linkHints"], d.privacy.linkHints),
            hideProtonAi: bool(p["hideProtonAi"], d.privacy.hideProtonAi),
        },
        window: {
            bounds: sanitizeBounds(w["bounds"]),
            maximized: bool(w["maximized"], d.window.maximized),
            nativeFrame: bool(w["nativeFrame"], d.window.nativeFrame),
        },
    };
};

/** Deep-merge a partial patch (from the settings UI) onto current prefs, then sanitise. */
export const mergePrefs = (current: Prefs, patch: unknown): Prefs => {
    const merge = (base: unknown, over: unknown): unknown => {
        if (!isObj(base) || !isObj(over)) return over === undefined ? base : over;
        const out: Plain = {...base};
        for (const [k, v] of Object.entries(over)) {
            if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
            out[k] = merge(base[k], v);
        }
        return out;
    };
    return sanitizePrefs(merge(current, patch));
};

/** HTTP cache budget derived from the allowance (MB). Kept well under the allowance. */
export const httpCacheBudgetMB = (allowanceMB: number): number =>
    Math.round(Math.min(256, Math.max(16, allowanceMB * 0.35)));

export interface MailboxExtras {
    listDates: boolean;
    labelsFirst: boolean;
    hideUpsell: boolean;
    doubleClickWindow: boolean;
    wideResize: boolean;
}

/**
 * Mailbox additions that are active on this platform. Actual dates and message
 * windows apply everywhere; on macOS the sidebar order, the upgrade button and the
 * separator keep Proton's own behaviour. (Proton's settings gear is removed on every
 * platform, see buildBaseCss.)
 */
export const mailboxExtras = (prefs: Prefs, platform: string): MailboxExtras => {
    const on = platform !== "darwin";
    const l = prefs.layout;
    return {
        listDates: l.listDates === "actual",
        labelsFirst: on && l.labelsFirst,
        hideUpsell: on && l.hideUpsell,
        doubleClickWindow: l.doubleClickWindow,
        wideResize: on && l.wideResize,
    };
};
