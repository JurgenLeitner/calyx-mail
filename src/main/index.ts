/**
 * Calyx — main process entry point.
 */

import fs from "node:fs";
import path from "node:path";
import {app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, session, shell, type IpcMainInvokeEvent, type Session} from "electron";

import {APP_ACTIONS, STORAGE_CLEAR_KINDS, type AppAction, type AppInfo, type ShellTheme, type StorageClearKind} from "../shared/ipc.js";
import {httpCacheBudgetMB, type Prefs} from "../shared/prefs.js";
import {resolveActiveTheme, shellVariables} from "../shared/proton-css.js";
import {APP_ID, APP_NAME, PROTON_PARTITION, PROTON_SETTINGS_URL, RESOURCES_ROOT, UI_ORIGIN} from "./constants.js";
import {AttachmentService} from "./attachments.js";
import {applySpelling, attachLinkHints, installTextMenus} from "./context-menu.js";
import {ComposerPaste, pasteStyle} from "./composer.js";
import {applyLaunchAtLogin, applyUnreadBadge, chooseFolder, handleClassicDownload, resolveDownloadFolder, revealFile, saveBytes, TrayController} from "./desktop.js";
import {canInstallUpdateFromFile, installUpdateFromFile, setShortcut, shortcutStatus} from "./integration.js";
import {checkForUpdates} from "./updater.js";
import {parseLaunchArgs, type LaunchRequest} from "./launch-args.js";
import {createLogger, initLogger} from "./logger.js";
import {installMacMenu} from "./macos.js";
import {installNetworkPolicy, lockDownShellSession, networkDiagnostics, purifyUserAgent} from "./network.js";
import {PrefsStore} from "./prefs-store.js";
import {MailboxHelper} from "./mailbox.js";
import {Presentation} from "./presentation.js";
import {
    applyProtonPermissions,
    applyShellPermissions,
    devToolsAllowed,
    installWebContentsGuards,
    isInAppProtonUrl,
    openExternalSafely,
    registerPrivilegedSchemes,
    registerUiProtocol,
} from "./security.js";
import {SendService} from "./send.js";
import {runStartupCleanup, StorageManager} from "./storage.js";
import {openDefaultApps, syncWindowsEntries, windowsEntriesSupported} from "./windows-entries.js";
import {MainWindow} from "./window.js";

const MB = 1024 * 1024;

// ------------------------------------------------------------------ identity & data directory

app.setName(APP_NAME);
if (process.env["PORTABLE_EXECUTABLE_DIR"]) {
    // Portable build: keep all data beside the executable.
    app.setPath("userData", path.join(process.env["PORTABLE_EXECUTABLE_DIR"], "Calyx-data"));
} else if (!app.isPackaged && process.env["CALYX_TEST_PROFILE"]) {
    // Automated tests run against a throw-away synthetic profile.
    app.setPath("userData", path.resolve(process.env["CALYX_TEST_PROFILE"]));
}
const dataDir = app.getPath("userData");
app.setPath("crashDumps", path.join(dataDir, "Crashpad"));
app.setAppLogsPath(path.join(dataDir, "logs"));
initLogger(path.join(dataDir, "logs"), !app.isPackaged && process.env["CALYX_LOG_LEVEL"] === "debug" ? "debug" : "warn");
const log = createLogger("main");

const firstRun = !fs.existsSync(path.join(dataDir, "preferences.json"));
runStartupCleanup(dataDir);
const prefsStore = new PrefsStore(dataDir);
if (firstRun && process.platform === "linux") {
    // On Linux Chromium downloads spelling dictionaries from Google; opt-in only.
    prefsStore.update({privacy: {spellcheck: false}});
}
const composerPaste = new ComposerPaste(() => pasteStyle(prefsStore.get().composer));
const linkHints = (wc: Electron.WebContents): void => attachLinkHints(wc, {enabled: () => prefsStore.get().privacy.linkHints, isInApp: (url) => isInAppProtonUrl(url)});

let safeMode = process.argv.includes("--safe-mode");

// A packaged build refuses remote debugging unless explicitly unlocked for diagnostics.
if (app.isPackaged && !process.argv.includes("--calyx-devtools")) {
    const sw = app.commandLine;
    if (sw.hasSwitch("remote-debugging-port") || sw.hasSwitch("remote-debugging-pipe") || sw.hasSwitch("inspect") || sw.hasSwitch("inspect-brk")) {
        log.error("debugging switches refused in packaged build");
        app.exit(1);
    }
}

// ------------------------------------------------------------------ engine switches (before ready)

const startupPrefs = prefsStore.get();
app.commandLine.appendSwitch("disk-cache-size", String(httpCacheBudgetMB(startupPrefs.storage.allowanceMB) * MB));
// Don't persist compiled GPU shaders (~10 MB); they are rebuilt quickly at startup.
app.commandLine.appendSwitch("disable-gpu-shader-disk-cache");
if (process.platform === "linux") {
    // Native Wayland where available (Hyprland, Omarchy), X11 otherwise.
    app.commandLine.appendSwitch("ozone-platform-hint", "auto");
    app.commandLine.appendSwitch("enable-features", "WaylandWindowDecorations");
}
app.enableSandbox();
registerPrivilegedSchemes();
if (process.platform === "win32") app.setAppUserModelId(APP_ID);
// Windows/Linux: no menu bar. macOS gets its standard application menu in bootstrap().
if (process.platform !== "darwin") Menu.setApplicationMenu(null);

// Passed to a running Calyx as it is: Chromium may reorder the command line it forwards itself.
const launch = {args: process.argv.slice(1), cwd: process.cwd()};
const launchRequest = (args: readonly string[], cwd: string): LaunchRequest => parseLaunchArgs(args, cwd, app.isPackaged ? [] : [path.resolve(app.getAppPath())]);

if (!app.requestSingleInstanceLock(launch)) {
    app.quit();
} else {
    void app.whenReady().then(bootstrap).catch((e) => {
        log.error("bootstrap failed", e);
        dialog.showErrorBox(APP_NAME, "Calyx could not start. See the log in the data folder.");
        app.exit(1);
    });
}

// ------------------------------------------------------------------ bootstrap

let mainWindow: MainWindow | null = null;
let protonSession: Session;
let presentation: Presentation;
let storage: StorageManager;
let tray: TrayController;
let attachments: AttachmentService;
let mailbox: MailboxHelper;
let lastDownload: string | null = null;
let quitting = false;

const iconPath = (): string => path.join(RESOURCES_ROOT, "icons", "icon.png");
/** Folder holding the installed app (on macOS the whole Calyx.app bundle). */
const installDir = (): string => (process.platform === "darwin" ? path.resolve(process.execPath, "..", "..", "..") : path.dirname(process.execPath));

const currentTheme = () => resolveActiveTheme(prefsStore.get(), nativeTheme.shouldUseDarkColors);

const shellTheme = (): ShellTheme => {
    const theme = currentTheme();
    const prefs = prefsStore.get();
    return {mode: theme.mode, themeId: theme.id, vars: shellVariables(prefs, theme), reduceMotion: prefs.appearance.reduceMotion};
};

/** Make prefers-color-scheme in Proton follow the active Calyx theme. */
const syncNativeTheme = (prefs: Prefs): void => {
    const choice = prefs.appearance.theme;
    if (choice === "system") nativeTheme.themeSource = "system";
    else nativeTheme.themeSource = resolveActiveTheme(prefs, false).mode;
};

const applyAppearance = async (): Promise<void> => {
    attachments?.pushTheme();
    attachments?.refreshClickHandler();
    if (!mainWindow) return;
    mainWindow.pushTheme(shellTheme());
    await presentation.apply(mainWindow.proton.webContents);
    for (const w of BrowserWindow.getAllWindows()) {
        if (w !== mainWindow.win && !w.isDestroyed() && w.webContents.session === protonSession) void presentation.apply(w.webContents);
    }
    mailbox?.refresh();
    mainWindow.setState({safeMode, refinementsDegraded: presentation.isDegraded});
};

async function bootstrap(): Promise<void> {
    const shellSession = session.defaultSession;
    registerUiProtocol(shellSession);
    lockDownShellSession(shellSession);
    applyShellPermissions(shellSession);

    protonSession = session.fromPartition(PROTON_PARTITION);
    const ua = purifyUserAgent(protonSession.getUserAgent());
    protonSession.setUserAgent(ua);
    app.userAgentFallback = ua;
    installNetworkPolicy(protonSession, {
        blockTelemetry: () => prefsStore.get().privacy.blockProtonTelemetry,
        blockThirdParty: () => prefsStore.get().privacy.blockThirdPartyRequests,
        blockProtonAi: () => prefsStore.get().privacy.hideProtonAi,
        allowHost: (host) => process.platform === "linux" && prefsStore.get().privacy.spellcheck && host === "redirector.gvt1.com",
    });
    applyProtonPermissions(protonSession, () => prefsStore.get().notifications.enabled);
    applySpelling(protonSession, prefsStore.get().privacy);
    installTextMenus({
        privacy: () => prefsStore.get().privacy,
        setPrivacy: (patch) => prefsStore.update({privacy: patch}),
        openLink: (url) => openExternalSafely(url),
        isInApp: (url) => isInAppProtonUrl(url),
    });

    const protonWindowOptions = (): Electron.BrowserWindowConstructorOptions => ({
        width: 1000,
        height: 760,
        autoHideMenuBar: true,
        backgroundColor: shellTheme().vars["--c-reader"],
        icon: iconPath(),
        webPreferences: {
            partition: PROTON_PARTITION,
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
            webSecurity: true,
            devTools: devToolsAllowed(),
            navigateOnDragDrop: false,
            safeDialogs: true,
        },
    });
    installWebContentsGuards(protonWindowOptions);

    syncNativeTheme(prefsStore.get());

    presentation = new Presentation(
        () => prefsStore.get(),
        () => currentTheme(),
        () => safeMode,
        (degraded) => {
            mainWindow?.setState({refinementsDegraded: degraded});
            if (degraded) {
                mainWindow?.toast({
                    kind: "warning",
                    message: "Proton's layout changed. Calyx switched to colour-only styling so everything keeps working.",
                });
            }
        },
    );

    storage = new StorageManager({
        dataDir,
        installDir: installDir(),
        protonSession: () => protonSession,
        shellSession: () => shellSession,
        protonContents: () => mainWindow?.proton.webContents ?? null,
        prefs: () => prefsStore.get(),
        previews: () => attachments.stats(),
        clearPreviews: () => attachments.clearUnusedTemp(),
    });

    tray = new TrayController(iconPath(), {
        show: () => mainWindow?.show(),
        settings: () => {
            mainWindow?.show();
            mainWindow?.setState({settingsOpen: true, settingsSection: null});
        },
        about: () => {
            mainWindow?.show();
            // Reset first so a repeated request still switches the page if settings are already open.
            mainWindow?.setState({settingsSection: null});
            mainWindow?.setState({settingsOpen: true, settingsSection: "about"});
        },
        safeMode: () => void handleAction("enter-safe-mode"),
        checkUpdates: () => void handleAction("check-updates"),
        installUpdate: canInstallUpdateFromFile() ? () => void handleAction("install-update") : null,
        quit: () => void handleAction("quit"),
    });
    tray.sync(prefsStore.get().tray.enabled);

    if (process.platform === "darwin") {
        app.setAboutPanelOptions({applicationName: APP_NAME, applicationVersion: app.getVersion(), copyright: "GPL-3.0-or-later. Not affiliated with Proton AG."});
        installMacMenu({
            about: () => app.showAboutPanel(),
            settings: () => void handleAction("open-settings"),
            checkUpdates: () => void handleAction("check-updates"),
            reload: () => void handleAction("reload"),
            show: () => mainWindow?.show(),
        });
    }

    attachments = new AttachmentService({
        dataDir,
        prefs: () => prefsStore.get(),
        protonContents: () => mainWindow?.proton.webContents ?? null,
        theme: () => {
            const t = shellTheme();
            return {mode: t.mode, vars: t.vars};
        },
        iconPath: process.platform === "linux" ? iconPath() : undefined,
        safeMode: () => safeMode,
        mainWindow: () => mainWindow?.win ?? null,
        toast: (t) => mainWindow?.toast(t),
        classicDownload: (item) =>
            handleClassicDownload(item, prefsStore.get(), ({ok, file, name}) => {
                if (ok && file) {
                    lastDownload = file;
                    mainWindow?.toast({kind: "success", message: `Saved ${name}`, action: "show-last-download", actionLabel: "Show in folder"});
                } else {
                    mainWindow?.toast({kind: "error", message: `Download of ${name} did not complete.`});
                }
            }),
        saveBytes: async (parent, name, data, ask) => {
            try {
                const saved = await saveBytes(parent, name, data, ask, prefsStore.get());
                if (saved) lastDownload = saved;
                return saved;
            } catch (e) {
                log.warn("save failed", (e as Error).message);
                dialog.showErrorBox(APP_NAME, `The file could not be saved: ${(e as Error).message}`);
                return null;
            }
        },
    });
    attachments.install(protonSession);

    mailbox = new MailboxHelper({
        prefs: () => prefsStore.get(),
        setListRatio: (ratio) => prefsStore.update({layout: {listRatio: ratio}}),
        safeMode: () => safeMode,
        createReaderWindow: () => {
            const win = new BrowserWindow({...protonWindowOptions(), width: 900, height: 860, title: `${APP_NAME} — Message`});
            win.setMenuBarVisibility(false);
            // Proton's page title contains the subject and address; keep them out of the window list.
            win.on("page-title-updated", (e) => e.preventDefault());
            presentation.attach(win.webContents);
            linkHints(win.webContents);
            composerPaste.attach(win.webContents);
            attachments.attachToProton(win.webContents, true);
            return win;
        },
    });

    registerIpc();
    createMainWindow();
    void syncWindowsEntries(prefsStore.get().windows);

    nativeTheme.on("updated", () => {
        if (prefsStore.get().appearance.theme === "system") void applyAppearance();
    });

    prefsStore.on("change", (next: Prefs, prev: Prefs) => {
        // The list width alone (dragged in the page) needs no restyling.
        const layoutKey = (p: Prefs) => JSON.stringify({...p.layout, listRatio: null});
        if (
            JSON.stringify(next.appearance) !== JSON.stringify(prev.appearance) ||
            layoutKey(next) !== layoutKey(prev) ||
            next.privacy.hideProtonAi !== prev.privacy.hideProtonAi
        ) {
            if (next.appearance.refinements && !prev.appearance.refinements) presentation.resetDegraded();
            syncNativeTheme(next);
            void applyAppearance();
        }
        if (next.tray.enabled !== prev.tray.enabled) tray.sync(next.tray.enabled);
        if (next.attachments.openOnClick !== prev.attachments.openOnClick || next.attachments.messageWindows !== prev.attachments.messageWindows) attachments.refreshClickHandler();
        if (JSON.stringify(next.composer) !== JSON.stringify(prev.composer)) composerPaste.refresh();
        if (JSON.stringify(next.windows) !== JSON.stringify(prev.windows)) void syncWindowsEntries(next.windows);
        if (next.startup.launchAtLogin !== prev.startup.launchAtLogin) applyLaunchAtLogin(next.startup.launchAtLogin);
        if (next.privacy.spellcheck !== prev.privacy.spellcheck || next.privacy.spellLanguages.join() !== prev.privacy.spellLanguages.join()) applySpelling(protonSession, next.privacy);
        if (next.notifications.unreadBadge !== prev.notifications.unreadBadge && mainWindow) {
            applyUnreadBadge(mainWindow.win, 0, null);
            mainWindow.pushState();
        }
        if (next.storage.allowanceMB !== prev.storage.allowanceMB) {
            void storage.enforce().then((warning) => warning && mainWindow?.setState({storageWarning: warning}));
        }
    });

    // Startup storage check (after first paint), then periodic monitoring.
    setTimeout(() => {
        void storage.enforce().then((warning) => {
            if (warning) mainWindow?.setState({storageWarning: warning});
        });
    }, 8_000);
    storage.startMonitoring((warning) => mainWindow?.setState({storageWarning: warning}));
    setInterval(() => attachments.retryPendingDeletes(), 60_000);
}

function createMainWindow(): void {
    mainWindow = new MainWindow({
        prefs: prefsStore,
        protonSession,
        preloadPath: MainWindow.preloadPath(),
        iconPath: process.platform === "linux" ? iconPath() : undefined,
        initialTheme: shellTheme,
        safeMode: () => safeMode,
        onAction: (a) => void handleAction(a as AppAction),
        onUnreadChange: (n) => tray.setUnread(n),
        trayActive: () => tray.active,
    });
    presentation.attach(mainWindow.proton.webContents);
    linkHints(mainWindow.proton.webContents);
    composerPaste.attach(mainWindow.proton.webContents);
    attachments.attachToProton(mainWindow.proton.webContents);
    mailbox.attach(mainWindow.proton.webContents);
    send.attach(mainWindow.proton.webContents);
    mainWindow.proton.webContents.on("did-create-window", (child) => presentation.attach(child.webContents));
    mainWindow.win.on("closed", () => {
        mainWindow = null;
        // Viewers and message windows belong to the mailbox window; closing it (quit) closes them too.
        attachments?.closeAll();
        mailbox?.closeAll();
    });
}

const send = new SendService({
    contents: () => mainWindow?.proton.webContents ?? null,
    reveal: () => {
        mainWindow?.show();
        if (mainWindow?.shellState.settingsOpen) mainWindow.setState({settingsOpen: false});
    },
    toast: (t) => mainWindow?.toast(t),
});
send.handle(launchRequest(launch.args, launch.cwd));

app.on("second-instance", (_e, _argv, _cwd, data) => {
    mainWindow?.show();
    const d = data as {args?: unknown; cwd?: unknown} | null;
    if (d && Array.isArray(d.args) && d.args.every((a) => typeof a === "string") && typeof d.cwd === "string") send.handle(launchRequest(d.args as string[], d.cwd));
});
// macOS: clicking the Dock icon brings the (hidden) window back.
app.on("activate", () => mainWindow?.show());

app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
});

// Normal shutdown: close viewers and delete every temporary preview file.
app.on("will-quit", () => attachments?.shutdown());

app.on("before-quit", (e) => {
    mainWindow?.markQuitting();
    prefsStore.flush();
    if (quitting) return;
    quitting = true;
    storage?.stop();
    if (prefsStore.get().storage.clearSessionOnExit && protonSession) {
        e.preventDefault();
        void Promise.allSettled([protonSession.clearStorageData(), protonSession.clearCache()]).finally(() => app.quit());
    }
});

// ------------------------------------------------------------------ actions

async function handleAction(action: AppAction): Promise<void> {
    const mw = mainWindow;
    const prefs = prefsStore.get();
    switch (action) {
        case "reload":
            mw?.reloadProton();
            break;
        case "go-home":
            mw?.goHome();
            break;
        case "go-back":
            if (mw?.proton.webContents.navigationHistory.canGoBack()) mw.proton.webContents.navigationHistory.goBack();
            break;
        case "open-settings":
            mw?.setState({settingsOpen: true, settingsSection: null});
            break;
        case "close-settings":
            mw?.setState({settingsOpen: false});
            break;
        case "toggle-sidebar":
            prefsStore.update({layout: {sidebarCollapsed: !prefs.layout.sidebarCollapsed}});
            break;
        case "toggle-theme-mode": {
            const active = currentTheme();
            const target = active.mode === "dark" ? prefs.appearance.lightTheme : prefs.appearance.darkTheme;
            prefsStore.update({appearance: {theme: target}});
            break;
        }
        case "enter-safe-mode":
        case "exit-safe-mode":
            safeMode = action === "enter-safe-mode";
            mw?.show();
            await applyAppearance();
            mw?.toast({
                kind: "info",
                message: safeMode ? "Safe mode: showing Proton's standard interface without Calyx styling." : "Calyx styling restored.",
            });
            break;
        case "zoom-in":
        case "zoom-out":
        case "zoom-reset": {
            const step = action === "zoom-in" ? 0.05 : action === "zoom-out" ? -0.05 : 0;
            const next = action === "zoom-reset" ? 1 : Math.round((prefs.appearance.uiScale + step) * 100) / 100;
            prefsStore.update({appearance: {uiScale: next}});
            break;
        }
        case "choose-download-folder": {
            if (!mw) break;
            const folder = await chooseFolder(mw.win, prefs.downloads.folder);
            if (folder) prefsStore.update({downloads: {mode: "folder", folder}});
            break;
        }
        case "open-download-folder":
            void shell.openPath(resolveDownloadFolder(prefs));
            break;
        case "open-data-folder":
            void shell.openPath(dataDir);
            break;
        case "show-last-download":
            if (lastDownload) revealFile(lastDownload);
            break;
        case "reset-app-data": {
            if (!mw) break;
            const r = await dialog.showMessageBox(mw.win, {
                type: "warning",
                buttons: ["Cancel", "Reset and restart"],
                defaultId: 0,
                cancelId: 0,
                title: "Reset application data",
                message: "Reset all Calyx data on this device?",
                detail: "This signs you out of Proton in Calyx, clears all caches and site data, and restores default settings. Your mailbox on Proton's servers is not affected.",
            });
            if (r.response !== 1) break;
            await Promise.allSettled([
                protonSession.clearStorageData(),
                protonSession.clearCache(),
                session.defaultSession.clearStorageData(),
                session.defaultSession.clearCache(),
            ]);
            prefsStore.reset();
            try {
                fs.writeFileSync(path.join(dataDir, "pending-cleanup.json"), "{}");
            } catch {
                /* ignore */
            }
            app.relaunch();
            app.exit(0);
            break;
        }
        case "open-proton-settings":
            // Proton's own settings, in the user's browser (not inside Calyx).
            openExternalSafely(PROTON_SETTINGS_URL);
            break;
        case "open-default-apps":
            openDefaultApps();
            break;
        case "check-updates":
            await checkForUpdates({parent: () => mainWindow?.win ?? null, toast: (t) => mainWindow?.toast(t)});
            break;
        case "install-update":
            await installUpdateFromFile(mw?.win ?? null);
            break;
        case "quit":
            app.quit();
            break;
    }
}

// ------------------------------------------------------------------ IPC

const fromShell = (event: IpcMainInvokeEvent): boolean => {
    const frameUrl = event.senderFrame?.url ?? "";
    return !!mainWindow && event.sender === mainWindow.win.webContents && frameUrl.startsWith(`${UI_ORIGIN}/`);
};

/** Full GPL text shipped inside the app (electron-builder `files`), for the About page. */
let licenceText: string | null = null;
const readLicence = (): string => {
    if (licenceText === null) {
        try {
            licenceText = fs.readFileSync(path.join(app.getAppPath(), "LICENSE"), "utf8");
        } catch (e) {
            log.warn("licence text unavailable", e);
            return "";
        }
    }
    return licenceText;
};

function registerIpc(): void {
    const handle = (channel: string, fn: (...args: unknown[]) => unknown) =>
        ipcMain.handle(channel, async (event, ...args) => {
            if (!fromShell(event)) throw new Error("forbidden");
            return fn(...args);
        });

    handle("prefs:get", () => prefsStore.get());
    handle("prefs:set", (patch) => prefsStore.update(patch));
    handle("app:info", (): AppInfo => ({
        name: APP_NAME,
        version: app.getVersion(),
        electron: process.versions.electron,
        chrome: process.versions.chrome,
        platform: process.platform,
        arch: process.arch,
        dataDir,
        installDir: installDir(),
        portable: !!process.env["PORTABLE_EXECUTABLE_DIR"],
        packaged: app.isPackaged,
        canInstallUpdate: canInstallUpdateFromFile(),
        windowsEntries: windowsEntriesSupported(),
        safeMode,
    }));
    handle("app:action", (action) => {
        if (typeof action !== "string" || !(APP_ACTIONS as readonly string[]).includes(action)) throw new Error("unknown action");
        return handleAction(action as AppAction);
    });
    handle("storage:report", () => storage.report());
    handle("storage:clear", async (kind) => {
        if (typeof kind !== "string" || !(STORAGE_CLEAR_KINDS as readonly string[]).includes(kind)) throw new Error("unknown kind");
        await storage.clear(kind as StorageClearKind);
        if (mainWindow) mainWindow.setState({storageWarning: null});
        return storage.report();
    });
    handle("diag:network", () => networkDiagnostics());
    handle("shortcuts:status", () => shortcutStatus());
    handle("shortcuts:set", (kind, enabled) => {
        if ((kind !== "desktop" && kind !== "launcher") || typeof enabled !== "boolean") throw new Error("bad arguments");
        return setShortcut(kind, enabled);
    });
    handle("badge:set", (count, dataUrl) => {
        if (!mainWindow || typeof count !== "number") return;
        const enabled = prefsStore.get().notifications.unreadBadge;
        applyUnreadBadge(mainWindow.win, enabled ? Math.max(0, Math.floor(count)) : 0, typeof dataUrl === "string" ? dataUrl : null);
    });
    handle("app:licence", () => readLicence());
    handle("app:open-link", (url) => {
        // Only fixed documentation/source links from the About page.
        if (typeof url === "string" && /^https:\/\/(github\.com|proton\.me)\//.test(url)) openExternalSafely(url);
    });
}
