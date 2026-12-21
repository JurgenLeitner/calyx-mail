/**
 * The main window: a trusted local shell page (title bar, settings, status
 * screens) with the Proton web application in a separate, sandboxed
 * WebContentsView below the title bar.
 */

import path from "node:path";
import {BrowserWindow, screen, WebContentsView, type Session} from "electron";

import type {ShellState, ShellTheme, ShellToast} from "../shared/ipc.js";
import {PROTON_ENTRY_URL, PROTON_PARTITION, TITLE_BAR_HEIGHT, UI_ENTRY} from "./constants.js";
import {createLogger} from "./logger.js";
import {parseProtonTitle} from "../shared/title.js";
import type {PrefsStore} from "./prefs-store.js";
import {devToolsAllowed, isInAppProtonUrl} from "./security.js";

const log = createLogger("window");

export interface MainWindowDeps {
    prefs: PrefsStore;
    protonSession: Session;
    preloadPath: string;
    iconPath: string | undefined;
    initialTheme: () => ShellTheme;
    safeMode: () => boolean;
    onAction: (action: string) => void;
    onUnreadChange: (unread: number) => void;
    /** Whether a tray icon actually exists (some Linux desktops have no tray). */
    trayActive: () => boolean;
}

export class MainWindow {
    readonly win: BrowserWindow;
    readonly proton: WebContentsView;
    private state: ShellState;
    private quitting = false;
    private boundsTimer: NodeJS.Timeout | null = null;
    private overlayColors: {color: string; symbolColor: string} = {color: "#00000000", symbolColor: "#000000"};

    constructor(private readonly deps: MainWindowDeps) {
        const prefs = deps.prefs.get();
        const theme = deps.initialTheme();
        const linux = process.platform === "linux";
        const integrated = !(linux && prefs.window.nativeFrame);
        const bounds = this.restoreBounds(prefs.window.bounds);

        this.state = {
            view: "",
            unread: 0,
            status: "loading",
            statusDetail: "",
            settingsOpen: false,
            settingsSection: null,
            safeMode: deps.safeMode(),
            refinementsDegraded: false,
            storageWarning: null,
            canGoBack: false,
            platform: process.platform,
            integratedTitleBar: integrated,
        };

        this.overlayColors = {color: theme.vars["--c-chrome"] ?? "#ffffff", symbolColor: theme.vars["--c-text-weak"] ?? "#333333"};

        this.win = new BrowserWindow({
            title: "Calyx",
            show: false,
            ...bounds,
            minWidth: 640,
            minHeight: 440,
            backgroundColor: theme.vars["--c-chrome"],
            icon: deps.iconPath,
            autoHideMenuBar: true,
            ...(integrated
                ? {
                      titleBarStyle: "hidden" as const,
                      titleBarOverlay: {...this.overlayColors, height: TITLE_BAR_HEIGHT},
                      // macOS: centre the traffic lights in Calyx's title bar.
                      ...(process.platform === "darwin" ? {trafficLightPosition: {x: 14, y: Math.round((TITLE_BAR_HEIGHT - 16) / 2)}} : {}),
                  }
                : {}),
            webPreferences: {
                preload: deps.preloadPath,
                sandbox: true,
                contextIsolation: true,
                nodeIntegration: false,
                webSecurity: true,
                spellcheck: false,
                devTools: devToolsAllowed(),
                navigateOnDragDrop: false,
                safeDialogs: true,
            },
        });
        this.win.setMenuBarVisibility(false);
        if (prefs.window.maximized) this.win.maximize();

        this.proton = new WebContentsView({
            webPreferences: {
                partition: PROTON_PARTITION,
                sandbox: true,
                contextIsolation: true,
                nodeIntegration: false,
                nodeIntegrationInSubFrames: false,
                webSecurity: true,
                allowRunningInsecureContent: false,
                spellcheck: prefs.privacy.spellcheck,
                devTools: devToolsAllowed(),
                navigateOnDragDrop: false,
                safeDialogs: true,
                autoplayPolicy: "document-user-activation-required",
                enableWebSQL: false,
                backgroundThrottling: true,
            },
        });
        this.proton.setBackgroundColor(theme.vars["--c-reader"] ?? "#ffffff");
        this.win.contentView.addChildView(this.proton);
        this.layout();

        this.wireWindow();
        this.wireProton();

        void this.win.loadURL(UI_ENTRY);
        this.win.webContents.once("did-finish-load", () => {
            this.pushTheme(theme);
            this.pushState();
        });
        this.win.once("ready-to-show", () => {
            if (!(prefs.tray.enabled && prefs.tray.startMinimized && process.argv.includes("--calyx-autostart"))) {
                this.win.show();
            }
        });

        void this.proton.webContents.loadURL(PROTON_ENTRY_URL);
    }

    // ---------------------------------------------------------------- layout

    private restoreBounds(saved: {x: number; y: number; width: number; height: number} | null) {
        const fallback = {width: 1360, height: 860};
        if (!saved) return fallback;
        const visible = screen.getAllDisplays().some((d) => {
            const a = d.workArea;
            return saved.x < a.x + a.width - 80 && saved.x + saved.width > a.x + 80 && saved.y >= a.y - 20 && saved.y < a.y + a.height - 80;
        });
        return visible ? saved : fallback;
    }

    private layout(): void {
        const {width, height} = this.win.getContentBounds();
        const hideProton = this.state.settingsOpen || ["offline", "crashed", "error"].includes(this.state.status);
        this.proton.setBounds({x: 0, y: TITLE_BAR_HEIGHT, width, height: Math.max(0, height - TITLE_BAR_HEIGHT)});
        this.proton.setVisible(!hideProton);
    }

    private persistBounds(): void {
        if (this.boundsTimer) clearTimeout(this.boundsTimer);
        this.boundsTimer = setTimeout(() => {
            if (this.win.isDestroyed()) return;
            const maximized = this.win.isMaximized();
            const patch: Record<string, unknown> = {maximized};
            if (!maximized && !this.win.isMinimized() && !this.win.isFullScreen()) patch["bounds"] = this.win.getBounds();
            this.deps.prefs.update({window: patch});
        }, 500);
    }

    private wireWindow(): void {
        const w = this.win;
        w.on("resize", () => {
            this.layout();
            this.persistBounds();
        });
        w.on("move", () => this.persistBounds());
        w.on("maximize", () => this.persistBounds());
        w.on("unmaximize", () => this.persistBounds());
        w.on("enter-full-screen", () => this.layout());
        w.on("leave-full-screen", () => this.layout());
        w.on("focus", () => {
            if (!this.state.settingsOpen) this.proton.webContents.focus();
        });
        w.on("minimize", () => {
            const prefs = this.deps.prefs.get();
            if (prefs.tray.enabled && prefs.tray.minimizeToTray && this.deps.trayActive()) w.hide();
        });
        w.on("close", (e) => {
            const prefs = this.deps.prefs.get();
            // macOS convention: the red button hides the window; Calyx keeps running in
            // the Dock (click it to come back) until Cmd+Q.
            const keep = process.platform === "darwin" || (prefs.tray.enabled && prefs.tray.closeToTray && this.deps.trayActive());
            if (!this.quitting && keep) {
                e.preventDefault();
                if (process.platform !== "darwin" && prefs.tray.keepTaskbarIcon) {
                    // Stay on the taskbar (minimised, with the running mark) instead of disappearing.
                    if (w.isFullScreen()) w.setFullScreen(false);
                    w.minimize();
                    return;
                }
                if (w.isFullScreen()) {
                    // Hiding a full-screen window on macOS leaves an empty Space behind.
                    w.once("leave-full-screen", () => w.hide());
                    w.setFullScreen(false);
                } else {
                    w.hide();
                }
            }
        });
        w.webContents.on("before-input-event", (e, input) => this.handleShortcut(e, input));
        w.webContents.on("render-process-gone", (_e, details) => {
            log.error("shell renderer gone", details.reason);
            if (!w.isDestroyed()) void w.loadURL(UI_ENTRY);
        });
    }

    private wireProton(): void {
        const wc = this.proton.webContents;
        wc.on("page-title-updated", (e, title) => {
            e.preventDefault();
            const {view, unread} = parseProtonTitle(title);
            const changed = unread !== this.state.unread;
            this.setState({view, unread});
            if (changed) this.deps.onUnreadChange(unread);
        });
        wc.on("did-start-navigation", (details) => {
            if (details.isMainFrame && !details.isSameDocument && this.state.status !== "ready") this.setState({status: "loading", statusDetail: ""});
        });
        wc.on("did-finish-load", () => this.setState({status: "ready", statusDetail: ""}));
        wc.on("did-navigate", () => this.setState({canGoBack: wc.navigationHistory.canGoBack()}));
        wc.on("did-navigate-in-page", () => this.setState({canGoBack: wc.navigationHistory.canGoBack()}));
        wc.on("did-fail-load", (_e, code, description, _url, isMainFrame) => {
            if (!isMainFrame || code === -3 /* ABORTED */) return;
            const offline = [-106, -105, -109, -118, -130, -21, -100, -101, -102, -137].includes(code);
            log.warn("proton load failed", code, description);
            this.setState({status: offline ? "offline" : "error", statusDetail: description});
        });
        wc.on("render-process-gone", (_e, details) => {
            log.error("proton renderer gone", details.reason);
            this.setState({status: "crashed", statusDetail: details.reason});
        });
        wc.on("before-input-event", (e, input) => this.handleShortcut(e, input));
        wc.on("did-create-window", (child) => {
            child.setMenuBarVisibility(false);
            child.webContents.on("before-input-event", (e, input) => {
                if (input.type === "keyDown" && input.key === "Escape" && child.webContents.getURL().startsWith("blob:")) {
                    e.preventDefault();
                    child.close();
                }
            });
        });
        // Focus the window when Proton asks for it (e.g. clicking a desktop notification).
        wc.on("focus", () => {
            if (!this.win.isVisible()) this.win.show();
        });
    }

    // ------------------------------------------------------------- shortcuts

    private handleShortcut(e: Electron.Event, input: Electron.Input): void {
        if (input.type !== "keyDown") return;
        const mod = process.platform === "darwin" ? input.meta : input.control;
        const key = input.key.toLowerCase();
        const run = (action: string) => {
            e.preventDefault();
            this.deps.onAction(action);
        };
        if (mod && !input.shift && !input.alt && key === ",") return run(this.state.settingsOpen ? "close-settings" : "open-settings");
        if (key === "escape" && this.state.settingsOpen) return run("close-settings");
        if (mod && input.shift && !input.alt && key === "b") return run("toggle-sidebar");
        if (mod && input.shift && !input.alt && key === "l") return run("toggle-theme-mode");
        if (mod && input.alt && input.shift && key === "s") return run(this.deps.safeMode() ? "exit-safe-mode" : "enter-safe-mode");
        if ((mod && !input.shift && key === "r") || key === "f5") return run("reload");
        if (mod && (key === "=" || key === "+")) return run("zoom-in");
        if (mod && key === "-") return run("zoom-out");
        if (mod && key === "0") return run("zoom-reset");
        if (key === "f11") {
            e.preventDefault();
            this.win.setFullScreen(!this.win.isFullScreen());
            return;
        }
        if (input.alt && !mod && key === "arrowleft" && this.proton.webContents.navigationHistory.canGoBack()) {
            e.preventDefault();
            this.proton.webContents.navigationHistory.goBack();
            return;
        }
        if (mod && key === "q" && process.platform === "linux") return run("quit");
    }

    // ----------------------------------------------------------------- state

    get shellState(): ShellState {
        return {...this.state};
    }

    setState(patch: Partial<ShellState>): void {
        const before = this.state;
        this.state = {...this.state, ...patch};
        const layoutChanged = before.settingsOpen !== this.state.settingsOpen || before.status !== this.state.status;
        if (layoutChanged) {
            this.layout();
            if (!this.state.settingsOpen && this.state.status === "ready") this.proton.webContents.focus();
        }
        this.pushState();
    }

    pushState(): void {
        if (!this.win.isDestroyed()) this.win.webContents.send("shell:state", this.state);
    }

    pushTheme(theme: ShellTheme): void {
        if (this.win.isDestroyed()) return;
        this.win.webContents.send("shell:theme", theme);
        this.win.setBackgroundColor(theme.vars["--c-chrome"] ?? "#ffffff");
        this.proton.setBackgroundColor(theme.vars["--c-reader"] ?? "#ffffff");
        this.overlayColors = {color: theme.vars["--c-chrome"] ?? "#ffffff", symbolColor: theme.vars["--c-text-weak"] ?? "#333333"};
        if (this.state.integratedTitleBar && process.platform !== "darwin") {
            try {
                this.win.setTitleBarOverlay({...this.overlayColors, height: TITLE_BAR_HEIGHT});
            } catch {
                /* not supported on this platform/WM */
            }
        }
    }

    toast(toast: ShellToast): void {
        if (!this.win.isDestroyed()) this.win.webContents.send("shell:toast", toast);
    }

    // --------------------------------------------------------------- actions

    show(): void {
        if (this.win.isMinimized()) this.win.restore();
        this.win.show();
        this.win.focus();
    }

    reloadProton(): void {
        const wc = this.proton.webContents;
        const current = wc.getURL();
        this.setState({status: "loading", statusDetail: ""});
        if (current && isInAppProtonUrl(current)) wc.reload();
        else void wc.loadURL(PROTON_ENTRY_URL);
    }

    goHome(): void {
        void this.proton.webContents.loadURL(PROTON_ENTRY_URL);
    }

    markQuitting(): void {
        this.quitting = true;
    }

    static preloadPath(): string {
        return path.join(__dirname, "..", "preload", "shell.js");
    }
}
