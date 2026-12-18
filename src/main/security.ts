/**
 * Security hardening applied to every web contents and session.
 * See SECURITY.md for the full threat model.
 */

import fs from "node:fs";
import path from "node:path";
import {app, protocol, shell, type Session, type WebContents} from "electron";

import {IN_APP_HOSTS, UI_ROOT, UI_SCHEME} from "./constants.js";
import {createLogger} from "./logger.js";

const log = createLogger("security");

export const devToolsAllowed = (): boolean => !app.isPackaged || process.argv.includes("--calyx-devtools");

/** Must run before app "ready". */
export const registerPrivilegedSchemes = (): void => {
    protocol.registerSchemesAsPrivileged([
        // supportFetchAPI lets the attachment renderer fetch its own bundled font/cmap data; each page's CSP still decides what it may fetch.
        {scheme: UI_SCHEME, privileges: {standard: true, secure: true, supportFetchAPI: true, corsEnabled: false, stream: false}},
    ]);
};

const SHELL_CSP = [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'none'",
    "media-src 'none'",
    "object-src 'none'",
    "frame-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
].join("; ");

/** Attachment viewer window chrome (toolbar). Embeds only the render frame. */
const VIEWER_CSP = [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'none'",
    "media-src 'none'",
    "object-src 'none'",
    "frame-src calyx://render",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
].join("; ");

/**
 * Isolated render frame for attachment contents (separate origin from the viewer chrome,
 * no access to the viewer's bridge). Only bundled scripts run; documents cannot load
 * anything remote, and the preview session additionally blocks all network access.
 */
const RENDER_CSP = [
    "default-src 'none'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "worker-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src blob:",
    "font-src 'self' data: blob:",
    "connect-src 'self' blob: data:",
    "frame-src 'self' about:",
    "child-src 'self' about:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors calyx://viewer",
].join("; ");

const HOST_CSP: Record<string, string> = {app: SHELL_CSP, viewer: VIEWER_CSP, render: RENDER_CSP};

const MIME: Record<string, string> = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".wasm": "application/wasm",
    ".bcmap": "application/octet-stream",
    ".pfb": "application/octet-stream",
    ".ttf": "font/ttf",
    ".icc": "application/octet-stream",
    ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".woff2": "font/woff2",
    ".json": "application/json",
};

/**
 * Serve bundled UI files from dist/ui over calyx://<host>/ with a strict, per-host CSP.
 * The shell session serves only "app"; the attachment-viewer session only "viewer" and "render".
 */
export const registerUiProtocol = (session: Session, hosts: ReadonlyArray<"app" | "viewer" | "render"> = ["app"]): void => {
    const root = path.resolve(UI_ROOT);
    const allowed = new Set<string>(hosts);
    session.protocol.handle(UI_SCHEME, async (request) => {
        try {
            const url = new URL(request.url);
            if (!allowed.has(url.host) || request.method !== "GET") return new Response(null, {status: 404});
            const rel = decodeURIComponent(url.pathname).replace(/^\/+/, "");
            const file = path.resolve(root, rel);
            if (!file.startsWith(root + path.sep)) return new Response(null, {status: 403});
            const type = MIME[path.extname(file).toLowerCase()];
            if (!type) return new Response(null, {status: 404});
            const body = await fs.promises.readFile(file);
            return new Response(body, {
                status: 200,
                headers: {
                    "content-type": type,
                    "content-security-policy": HOST_CSP[url.host] ?? SHELL_CSP,
                    "x-content-type-options": "nosniff",
                    "cross-origin-opener-policy": "same-origin",
                    "referrer-policy": "no-referrer",
                    "cache-control": "no-store",
                },
            });
        } catch {
            return new Response(null, {status: 404});
        }
    });
};

const SAFE_EXTERNAL_PROTOCOLS = new Set(["https:", "http:", "mailto:"]);

/** Open a URL in the user's default browser, but only for safe schemes. */
export const openExternalSafely = (raw: string): void => {
    let url: URL;
    try {
        url = new URL(raw);
    } catch {
        return;
    }
    if (!SAFE_EXTERNAL_PROTOCOLS.has(url.protocol)) {
        log.warn("refused to open external URL with scheme", url.protocol);
        return;
    }
    void shell.openExternal(url.toString(), {activate: true}).catch((e) => log.warn("openExternal failed", e));
};

export const isInAppProtonUrl = (raw: string): boolean => {
    try {
        const u = new URL(raw);
        return u.protocol === "https:" && IN_APP_HOSTS.has(u.hostname);
    } catch {
        return false;
    }
};

/** Any bundled Calyx page (shell, attachment viewer, render frame). */
export const isUiUrl = (raw: string): boolean => {
    try {
        const u = new URL(raw);
        return u.protocol === `${UI_SCHEME}:` && ["app", "viewer", "render"].includes(u.host);
    } catch {
        return false;
    }
};

/**
 * Global guards for every web contents created by the app.
 * `childWindowFactory` creates hardened windows for Proton pop-ups (blob: previews, printing).
 */
export const installWebContentsGuards = (
    childWindowFactory: (opener: WebContents) => Electron.BrowserWindowConstructorOptions,
): void => {
    app.on("web-contents-created", (_event, contents) => {
        // No <webview> anywhere.
        contents.on("will-attach-webview", (e) => e.preventDefault());

        const guardNavigation = (e: Electron.Event, url: string): void => {
            if (isUiUrl(contents.getURL() || "") || isUiUrl(url)) {
                if (!isUiUrl(url)) {
                    e.preventDefault();
                }
                return;
            }
            if (isInAppProtonUrl(url)) return;
            e.preventDefault();
            openExternalSafely(url);
        };
        contents.on("will-navigate", (e) => guardNavigation(e, e.url));
        contents.on("will-redirect", (e) => {
            if (e.isMainFrame) guardNavigation(e, e.url);
        });

        contents.setWindowOpenHandler(({url}) => {
            if (isUiUrl(contents.getURL() || "")) {
                // The shell never opens windows; external links go through app actions.
                return {action: "deny"};
            }
            let parsed: URL | null = null;
            try {
                parsed = new URL(url);
            } catch {
                parsed = null;
            }
            const isBlobOrBlank = url === "about:blank" || (parsed?.protocol === "blob:" && isInAppProtonUrl(parsed.pathname));
            if (isBlobOrBlank || isInAppProtonUrl(url)) {
                return {action: "allow", overrideBrowserWindowOptions: childWindowFactory(contents)};
            }
            openExternalSafely(url);
            return {action: "deny"};
        });

        if (!devToolsAllowed()) {
            contents.on("devtools-opened", () => contents.closeDevTools());
        }
    });
};

/** Permission policy for the Proton session. */
export const applyProtonPermissions = (session: Session, notificationsEnabled: () => boolean): void => {
    const decide = (permission: string): boolean => {
        switch (permission) {
            case "notifications":
                return notificationsEnabled();
            case "clipboard-sanitized-write":
            case "fullscreen":
                return true;
            default:
                return false;
        }
    };
    session.setPermissionRequestHandler((_wc, permission, callback) => callback(decide(permission)));
    session.setPermissionCheckHandler((_wc, permission) => decide(permission));
    session.setDevicePermissionHandler(() => false);
    session.setDisplayMediaRequestHandler((_req, callback) => callback({}));
};

/** The shell session needs no permissions at all. */
export const applyShellPermissions = (session: Session): void => {
    session.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
    session.setPermissionCheckHandler(() => false);
    session.setDevicePermissionHandler(() => false);
};
