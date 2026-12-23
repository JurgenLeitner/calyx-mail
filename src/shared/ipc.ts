/**
 * IPC contract between the trusted shell UI (calyx://app) and the main process.
 * The Proton page has no preload script and therefore no IPC access at all.
 *
 * Keep in sync with the allow-list in src/preload/shell.ts (sandboxed preloads
 * cannot import local modules).
 */

export const INVOKE_CHANNELS = [
    "prefs:get",
    "prefs:set",
    "app:info",
    "app:action",
    "storage:report",
    "storage:clear",
    "diag:network",
    "badge:set",
    "app:open-link",
    "app:licence",
    "shortcuts:status",
    "shortcuts:set",
] as const;
export type InvokeChannel = (typeof INVOKE_CHANNELS)[number];

export const EVENT_CHANNELS = ["shell:state", "shell:theme", "shell:toast"] as const;
export type EventChannel = (typeof EVENT_CHANNELS)[number];

export const APP_ACTIONS = [
    "reload",
    "go-home",
    "go-back",
    "open-settings",
    "close-settings",
    "toggle-sidebar",
    "toggle-theme-mode",
    "enter-safe-mode",
    "exit-safe-mode",
    "choose-download-folder",
    "open-download-folder",
    "open-data-folder",
    "reset-app-data",
    "zoom-in",
    "zoom-out",
    "zoom-reset",
    "show-last-download",
    "check-updates",
    "install-update",
    "open-proton-settings",
    "open-default-apps",
    "quit",
] as const;
export type AppAction = (typeof APP_ACTIONS)[number];

export const STORAGE_CLEAR_KINDS = ["cache", "temp", "search", "logs", "previews"] as const;
export type StorageClearKind = (typeof STORAGE_CLEAR_KINDS)[number];

export type ProtonStatus = "loading" | "ready" | "offline" | "crashed" | "error";

export interface ShellState {
    /** Folder/view label derived from the page title (no address, no subject). */
    view: string;
    unread: number;
    status: ProtonStatus;
    /** Short, non-sensitive description of a load failure (e.g. "ERR_INTERNET_DISCONNECTED"). */
    statusDetail: string;
    settingsOpen: boolean;
    /** Page to show when settings open (e.g. the tray's "About and licence"); null = last used. */
    settingsSection: "about" | null;
    safeMode: boolean;
    /** Refinements requested by prefs but disabled because Proton's layout changed. */
    refinementsDegraded: boolean;
    storageWarning: string | null;
    canGoBack: boolean;
    platform: string;
    integratedTitleBar: boolean;
}

export interface ShellTheme {
    mode: "light" | "dark";
    themeId: string;
    vars: Record<string, string>;
    reduceMotion: boolean;
}

export interface ShellToast {
    kind: "info" | "success" | "warning" | "error";
    message: string;
    action?: AppAction;
    actionLabel?: string;
}

export interface StorageBreakdown {
    httpCache: number;
    codeCache: number;
    gpuCache: number;
    siteDataIndexedDb: number;
    siteDataLocalStorage: number;
    siteDataSessionStorage: number;
    siteDataCookies: number;
    serviceWorker: number;
    temp: number;
    /** Temporary attachment-preview files (normally zero; see STORAGE.md). */
    previewTemp: number;
    logs: number;
    crashReports: number;
    preferences: number;
    other: number;
}

export interface StorageReport {
    measuredAt: number;
    dataDir: string;
    total: number;
    breakdown: StorageBreakdown;
    allowanceBytes: number;
    httpCacheBudgetBytes: number;
    /** Proton message-content search databases detected (names only, never contents). */
    searchIndexPresent: boolean;
    searchIndexDatabases: number;
    installSize: number;
    installDir: string;
    overAllowance: boolean;
    /** Attachment viewer windows open now and the attachment bytes they hold in memory. */
    previews: {openViewers: number; inMemoryBytes: number};
}

export interface AppInfo {
    name: string;
    version: string;
    electron: string;
    chrome: string;
    platform: string;
    arch: string;
    dataDir: string;
    installDir: string;
    portable: boolean;
    packaged: boolean;
    /** "Install update from file" is available (installed Windows build). */
    canInstallUpdate: boolean;
    /** Explorer's "Send with Calyx" and the e-mail link handler can be set up (installed Windows build). */
    windowsEntries: boolean;
    safeMode: boolean;
}

export type ShortcutKind = "desktop" | "launcher";

export interface ShortcutStatus {
    desktop: boolean;
    /** Start menu (Windows) or application launcher entry (Linux). */
    launcher: boolean;
    /** Linux: the launcher entry comes from the system package and is managed by it. */
    launcherManagedBySystem: boolean;
    /** False in development builds. */
    canManage: boolean;
    platform: string;
}

export interface NetworkDiagnostics {
    since: number;
    blockedTelemetry: number;
    blockedAi: number;
    blockedThirdParty: Array<{host: string; count: number}>;
    allowedRemoteImageHosts: number;
}
