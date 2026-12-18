/**
 * Attachment preview.
 *
 * How an attachment reaches the viewer
 * ------------------------------------
 * Proton downloads the encrypted attachment, decrypts it in the page with its
 * own code, and hands the result to the browser as a short-lived in-memory
 * blob: URL (file-saver keeps it alive for ~40 s). Calyx cancels that browser
 * download before anything is written and reads the blob, in memory, from an
 * isolated JavaScript world of the Proton page (Proton's own scripts cannot see
 * that world). Proton's decryption is used unchanged; Calyx never sees keys.
 *
 * The bytes are held in the main process only while a viewer window shows them
 * and are released when it closes. Nothing is written to disk unless:
 *  - the in-memory read fails, and Chromium must deliver the blob as a file
 *    (it goes to the access-restricted "Preview Temp" folder and is deleted as
 *    soon as it has been read), or
 *  - the user chooses "Open in another app" (a temporary copy is required; it
 *    is deleted when the viewer closes, at quit, or at the next start), or
 *  - the user chooses Download and confirms a destination.
 *
 * Clicking an attachment
 * ----------------------
 * When enabled, a click listener in the same isolated world turns a click on an
 * attachment in an open e-mail into a click on that attachment's Download
 * button (so Proton fetches and decrypts it) and remembers the e-mail's
 * attachment list for switching. It never reads message content.
 */

import {execFile} from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {app, BrowserWindow, dialog, ipcMain, screen, session, shell, type DownloadItem, type IpcMainInvokeEvent, type Session, type WebContents} from "electron";

import type {ShellToast} from "../shared/ipc.js";
import type {Prefs} from "../shared/prefs.js";
import {describeFile, MAX_PREVIEW_BYTES, VIEWER_ORIGIN, type PreviewFileMeta, type PreviewSibling, type ViewerState, type ViewerTheme} from "../shared/viewer.js";
import {PREVIEW_PARTITION} from "./constants.js";
import {createLogger} from "./logger.js";
import {devToolsAllowed, openExternalSafely, registerUiProtocol} from "./security.js";

const log = createLogger("attachments");

/** Isolated world used for capture and the click handler. Distinct from the storage probe (1001) and layout probe (1002). */
const WORLD = 1003;
export const PREVIEW_TEMP_DIR = "Preview Temp";
const VIEWER_ENTRY = `${VIEWER_ORIGIN}/renderer/viewer/viewer.html`;

/** Development-build test switches (ignored in packaged builds). */
const testFlag = (name: string): boolean => !app.isPackaged && process.env[name] === "1";

const PROTON_BLOB = /^blob:https:\/\/mail\.proton\.me\/[0-9a-f-]{36}$/i;

/** Isolated-world script: click handling and the e-mail's attachment list. */
const interceptorCode = (enabled: boolean): string => `(() => {
  const st = window.__calyxAttach;
  if (st) { st.enabled = ${enabled}; return "updated"; }
  const s = window.__calyxAttach = { enabled: ${enabled}, ctx: null, seq: 0, pending: null };
  const items = (footer) => Array.from(footer.querySelectorAll('[data-testid="attachment-item"], [data-testid="attachment-thumbnail"]'));
  const isChip = (item) => item.getAttribute('data-testid') === 'attachment-thumbnail';
  const nameOf = (item) => {
    if (isChip(item)) { const n = item.querySelector('.attachment-thumbnail-name') || item; return (n.getAttribute('title') || n.textContent || '').trim(); }
    const b = item.querySelector('[data-testid$="--primary-action"]');
    const id = (b && b.getAttribute('data-testid')) || '';
    return id.replace(/^attachment-item:/, '').replace(/--primary-action$/, '');
  };
  const sizeOf = (item) => { const e = item.querySelector('[data-testid="attachment-item:size"]'); return e ? (e.textContent || '').trim() : ''; };
  const downloadButton = (item) => item.querySelector('[data-testid$="--secondary-action"]');
  // Attachment chips in the message list have no Download button of their own: Proton opens its preview,
  // whose Download hands the file over. Keep that preview invisible, press its Download, close it.
  const grabFromPreview = (chip) => {
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      obs.disconnect();
      clearTimeout(timer);
      const fp = document.querySelector('[data-testid="file-preview"]');
      if (!fp) return;
      if (!ok) { fp.style.removeProperty('opacity'); fp.style.removeProperty('pointer-events'); return; }
      setTimeout(() => { const c = fp.querySelector('[data-testid="preview:button:close"]'); if (c) c.click(); }, 400);
    };
    const look = () => {
      const fp = document.querySelector('[data-testid="file-preview"]');
      if (!fp) return;
      fp.style.setProperty('opacity', '0', 'important');
      fp.style.setProperty('pointer-events', 'none', 'important');
      const dl = fp.querySelector('[data-testid="file-preview:actions:download"]');
      if (!dl) return;
      dl.click();
      finish(true);
    };
    const obs = new MutationObserver(look);
    obs.observe(document.body, { childList: true, subtree: true });
    const timer = setTimeout(() => finish(false), 8000);
    chip.click();
    look();
    return true;
  };
  const fetchItem = (item) => {
    if (isChip(item)) return grabFromPreview(item);
    const btn = downloadButton(item);
    if (!btn) return false;
    btn.click();
    return true;
  };
  s.list = (ctxId) => (s.ctx && s.ctx.id === ctxId) ? s.ctx.items.map((it, i) => ({ index: i, name: nameOf(it), sizeLabel: sizeOf(it) })) : null;
  s.alive = (ctxId) => !!(s.ctx && s.ctx.id === ctxId && s.ctx.footer.isConnected);
  s.trigger = (ctxId, index, target) => {
    if (!s.alive(ctxId)) return false;
    const item = s.ctx.items[index];
    if (!item || !item.isConnected || (!isChip(item) && !downloadButton(item))) return false;
    s.pending = { ctx: ctxId, index, target, at: Date.now() };
    return fetchItem(item);
  };
  document.addEventListener('click', (e) => {
    if (!s.enabled || !e.isTrusted || e.button !== 0 || e.ctrlKey || e.shiftKey || e.metaKey || e.altKey) return;
    const t = e.target instanceof Element ? e.target : null;
    const chip = t && t.closest('[data-testid="attachment-thumbnail"]');
    const primary = chip || (t && t.closest('[data-testid$="--primary-action"], .message-attachmentTypeIcon'));
    if (!primary) return;
    const footer = chip ? chip.closest('[data-testid="attachment-thumbnails"]') : primary.closest('[data-testid="message-attachments"]');
    const item = chip || primary.closest('[data-testid="attachment-item"]');
    if (!footer || !item) return;
    if (!chip && !downloadButton(item)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const list = items(footer);
    s.ctx = { id: ++s.seq, footer, items: list };
    s.pending = { ctx: s.ctx.id, index: list.indexOf(item), target: null, at: Date.now() };
    fetchItem(item);
  }, true);
  return "installed";
})()`;

/** Isolated-world script: read a Proton blob: URL into memory (base64) and collect any pending click. */
const captureCode = (url: string): string => `(async () => {
  const s = window.__calyxAttach;
  let pending = null, siblings = null;
  if (s && s.pending && Date.now() - s.pending.at < 90000) {
    pending = { ctx: s.pending.ctx, index: s.pending.index, target: s.pending.target };
    siblings = s.list(s.pending.ctx);
    s.pending = null;
  }
  let data = null, error = null;
  try {
    const blob = await (await fetch(${JSON.stringify(url)})).blob();
    if (blob.size > ${MAX_PREVIEW_BYTES}) error = "too-large";
    else data = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });
  } catch (e) { error = String((e && e.name) || "fetch-failed"); }
  return { pending, siblings, data, error };
})()`;

interface CaptureResult {
    pending: {ctx: number; index: number; target: string | null} | null;
    siblings: PreviewSibling[] | null;
    data: string | null;
    error: string | null;
}

interface Viewer {
    key: string;
    win: BrowserWindow;
    /** The Proton page (main window or a message window) the attachments came from. */
    source: WebContents | null;
    ctxId: number | null;
    state: ViewerState;
    data: Buffer | null;
    tempDir: string | null;
    awaitTimer: NodeJS.Timeout | null;
}

export interface AttachmentDeps {
    dataDir: string;
    prefs: () => Prefs;
    protonContents: () => WebContents | null;
    theme: () => ViewerTheme;
    iconPath: string | undefined;
    safeMode: () => boolean;
    mainWindow: () => BrowserWindow | null;
    toast: (t: ShellToast) => void;
    /** Save a regular (non-preview) Proton download the classic way. */
    classicDownload: (item: DownloadItem) => void;
    /** Pick a destination and save bytes the user chose to download. */
    saveBytes: (parent: BrowserWindow | null, name: string, data: Buffer, ask: boolean) => Promise<string | null>;
}

export interface PreviewStats {
    openViewers: number;
    inMemoryBytes: number;
}

export class AttachmentService {
    private readonly viewers = new Map<number, Viewer>();
    /** Proton pages Calyx handles attachments for; true = a message window. */
    private readonly pages = new Map<WebContents, boolean>();
    private readonly diskCaptures = new Map<string, {resolve: (b: Buffer) => void; reject: (e: Error) => void}>();
    private readonly passthrough = new Set<string>();
    private readonly pendingDeletes = new Set<string>();
    private previewSession: Session | null = null;
    private aclApplied = false;
    private saveDir: string | null = null;

    constructor(private readonly deps: AttachmentDeps) {}

    get tempRoot(): string {
        return path.join(this.deps.dataDir, PREVIEW_TEMP_DIR);
    }

    stats(): PreviewStats {
        let bytes = 0;
        for (const v of this.viewers.values()) bytes += v.data?.length ?? 0;
        return {openViewers: this.viewers.size, inMemoryBytes: bytes};
    }

    // --------------------------------------------------------------- setup

    install(protonSession: Session): void {
        this.previewSession = session.fromPartition(PREVIEW_PARTITION, {cache: false});
        const ps = this.previewSession;
        registerUiProtocol(ps, ["viewer", "render"]);
        // The viewer never touches the network: only its own bundled files, blob: and data:.
        ps.webRequest.onBeforeRequest({urls: ["<all_urls>"]}, (d, cb) => {
            const ok = /^(calyx:\/\/(viewer|render)\/|blob:calyx:\/\/render\/|data:|devtools:)/.test(d.url);
            cb({cancel: !ok});
        });
        ps.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === "fullscreen"));
        ps.setPermissionCheckHandler((_wc, permission) => permission === "fullscreen");
        ps.setDevicePermissionHandler(() => false);
        ps.on("will-download", (e) => e.preventDefault());
        ps.setSpellCheckerEnabled(false);

        protonSession.on("will-download", (event, item, wc) => this.onProtonDownload(event, item, wc));
        this.registerIpc();
    }

    /** Install / update the isolated-world click handler on each Proton page load. */
    attachToProton(wc: WebContents, messageWindow = false): void {
        this.pages.set(wc, messageWindow);
        wc.once("destroyed", () => this.pages.delete(wc));
        const apply = () => {
            if (wc.isDestroyed()) return;
            let host = "";
            try {
                host = new URL(wc.getURL()).hostname;
            } catch {
                return;
            }
            if (host !== "mail.proton.me") return;
            wc.executeJavaScriptInIsolatedWorld(WORLD, [{code: interceptorCode(this.clickEnabled(wc))}], false).catch(() => undefined);
        };
        wc.on("dom-ready", apply);
        wc.on("did-navigate-in-page", apply);
    }

    refreshClickHandler(): void {
        for (const wc of this.pages.keys()) {
            if (wc.isDestroyed()) continue;
            wc.executeJavaScriptInIsolatedWorld(WORLD, [{code: `window.__calyxAttach ? (window.__calyxAttach.enabled = ${this.clickEnabled(wc)}) : null`}], false).catch(() => undefined);
        }
    }

    /** Message windows set to "download" leave attachments to Proton's normal save. */
    private viewerAllowed(wc: WebContents): boolean {
        return !(this.pages.get(wc) && this.deps.prefs().attachments.messageWindows === "download");
    }

    private clickEnabled(wc: WebContents): boolean {
        return this.deps.prefs().attachments.openOnClick && !this.deps.safeMode() && this.viewerAllowed(wc);
    }

    // ------------------------------------------------------------- capture

    private onProtonDownload(event: Electron.Event, item: DownloadItem, wc: WebContents): void {
        const url = item.getURL();
        const disk = this.diskCaptures.get(url);
        if (disk) {
            // Fallback: Chromium delivers the blob as a file in the restricted temp folder; read it and delete it at once.
            this.diskCaptures.delete(url);
            const file = path.join(this.ensureTempRoot(), `capture-${crypto.randomUUID()}.tmp`);
            item.setSavePath(file);
            item.once("done", (_e, st) => {
                if (st === "completed") {
                    fs.promises
                        .readFile(file)
                        .then((buf) => disk.resolve(buf))
                        .catch((err: Error) => disk.reject(err))
                        .finally(() => this.removeNow(file));
                } else {
                    this.removeNow(file);
                    disk.reject(new Error("The attachment could not be read from Proton."));
                }
            });
            return;
        }
        if (this.passthrough.delete(url) || !PROTON_BLOB.test(url) || !this.pages.has(wc)) {
            this.deps.classicDownload(item);
            return;
        }
        // Proton handed over a decrypted attachment: keep it in memory instead of writing it.
        event.preventDefault();
        void this.capture(wc, url, item.getFilename(), item.getMimeType(), item.getTotalBytes()).catch((e) => log.warn("capture failed", (e as Error).message));
    }

    private async capture(wc: WebContents, url: string, filename: string, mime: string, total: number): Promise<void> {
        let result: CaptureResult = {pending: null, siblings: null, data: null, error: "no-result"};
        try {
            result = (await wc.executeJavaScriptInIsolatedWorld(WORLD, [{code: captureCode(url)}], true)) as CaptureResult;
            if (testFlag("CALYX_TEST_FORCE_DISK_CAPTURE")) result = {...result, data: null};
        } catch (e) {
            log.warn("in-memory capture unavailable", (e as Error).message);
        }
        const prefs = this.deps.prefs();
        const preview = !!result.pending || (prefs.attachments.downloadsOpenViewer && this.viewerAllowed(wc));
        if (!preview) {
            // An ordinary Download click in Proton: save it as before.
            if (result.data) {
                const bytes = decodeDataUrl(result.data);
                this.releaseBlob(wc, url);
                const saved = await this.deps.saveBytes(BrowserWindow.fromWebContents(wc) ?? this.deps.mainWindow(), filename, bytes, prefs.downloads.mode === "ask");
                if (saved) this.deps.toast({kind: "success", message: `Saved ${path.basename(saved)}`, action: "show-last-download", actionLabel: "Show in folder"});
            } else if (result.error !== "too-large" || total > 0) {
                this.passthrough.add(url);
                wc.downloadURL(url);
            }
            return;
        }

        const meta = describeFile(filename, mime, total);
        const target = result.pending?.target ? this.viewerByKey(result.pending.target) : null;
        const viewer = target ?? this.openViewer(wc, result.pending?.ctx ?? null, result.siblings ?? [], result.pending?.index ?? -1);
        if (target) {
            if (target.awaitTimer) clearTimeout(target.awaitTimer);
            target.awaitTimer = null;
        }
        if (result.error === "too-large") {
            this.setViewerState(viewer, {status: "error", message: `This file is larger than ${Math.round(MAX_PREVIEW_BYTES / 1024 / 1024)} MB and can't be previewed. Use Proton's Download button instead.`, file: {...meta, size: total}});
            return;
        }
        let bytes: Buffer | null = result.data ? decodeDataUrl(result.data) : null;
        if (!bytes) {
            log.info("falling back to temporary-file capture");
            try {
                bytes = await new Promise<Buffer>((resolve, reject) => {
                    this.diskCaptures.set(url, {resolve, reject});
                    wc.downloadURL(url);
                    setTimeout(() => {
                        if (this.diskCaptures.delete(url)) reject(new Error("Timed out reading the attachment."));
                    }, 60_000);
                });
            } catch (e) {
                this.setViewerState(viewer, {status: "error", message: (e as Error).message, file: meta});
                return;
            }
        }
        this.releaseBlob(wc, url);
        if (viewer.win.isDestroyed()) return;
        this.loadIntoViewer(viewer, {...meta, size: bytes.length}, bytes, result.pending?.index ?? viewer.state.currentIndex);
    }

    /**
     * Proton (file-saver) keeps the decrypted blob alive for ~40 s after a download.
     * Chromium may page large blobs to disk (Partitions/proton/blob_storage) while
     * they exist, so release it as soon as Calyx holds the bytes: Chromium then
     * deletes any paged pieces. Proton's own later revoke becomes a no-op.
     */
    private releaseBlob(wc: WebContents, url: string): void {
        if (wc.isDestroyed()) return;
        void wc.executeJavaScriptInIsolatedWorld(WORLD, [{code: `URL.revokeObjectURL(${JSON.stringify(url)})`}]).catch(() => undefined);
    }

    // ------------------------------------------------------------- viewers

    private viewerByKey(key: string): Viewer | null {
        for (const v of this.viewers.values()) if (v.key === key && !v.win.isDestroyed()) return v;
        return null;
    }

    private openViewer(source: WebContents, ctxId: number | null, siblings: PreviewSibling[], index: number): Viewer {
        const theme = this.deps.theme();
        const main = this.deps.mainWindow();
        const area = screen.getDisplayMatching(main?.getBounds() ?? screen.getPrimaryDisplay().bounds).workArea;
        const width = Math.min(1100, Math.round(area.width * 0.7));
        const height = Math.min(900, Math.round(area.height * 0.85));
        const offset = (this.viewers.size % 6) * 28;
        const win = new BrowserWindow({
            title: "Calyx Viewer",
            width,
            height,
            x: area.x + Math.round((area.width - width) / 2) + offset,
            y: area.y + Math.round((area.height - height) / 2) + offset,
            minWidth: 520,
            minHeight: 380,
            show: false,
            autoHideMenuBar: true,
            backgroundColor: theme.vars["--c-reader"] ?? "#ffffff",
            icon: this.deps.iconPath,
            webPreferences: {
                partition: PREVIEW_PARTITION,
                preload: path.join(__dirname, "..", "preload", "viewer.js"),
                sandbox: true,
                contextIsolation: true,
                nodeIntegration: false,
                nodeIntegrationInSubFrames: false,
                webSecurity: true,
                allowRunningInsecureContent: false,
                plugins: false,
                spellcheck: false,
                devTools: devToolsAllowed(),
                navigateOnDragDrop: false,
                safeDialogs: true,
                enableWebSQL: false,
                v8CacheOptions: "none",
                autoplayPolicy: "document-user-activation-required",
            },
        });
        win.setMenuBarVisibility(false);
        const viewer: Viewer = {
            key: crypto.randomUUID(),
            win,
            source,
            ctxId,
            data: null,
            tempDir: null,
            awaitTimer: null,
            state: {seq: 0, status: "loading", message: "Getting the attachment from Proton…", file: null, siblings, currentIndex: index, canSwitch: ctxId !== null && siblings.length > 1, openedExternally: false},
        };
        const id = win.webContents.id;
        this.viewers.set(id, viewer);

        win.webContents.on("will-frame-navigate", (e) => {
            // Only the bundled render page may load in the viewer's frame.
            if (!e.isMainFrame && !/^calyx:\/\/render\/renderer\/render\/render\.html$/.test(e.url) && !/^about:(blank|srcdoc)$/.test(e.url)) e.preventDefault();
        });
        win.webContents.on("before-input-event", (e, input) => this.viewerShortcut(viewer, e, input));
        win.webContents.on("render-process-gone", (_e, d) => {
            log.warn("viewer renderer gone", d.reason);
            if (!win.isDestroyed()) win.close();
        });
        win.on("closed", () => this.releaseViewer(id));
        win.once("ready-to-show", () => win.show());
        void win.loadURL(VIEWER_ENTRY);
        return viewer;
    }

    private viewerShortcut(v: Viewer, e: Electron.Event, input: Electron.Input): void {
        if (input.type !== "keyDown") return;
        const mod = process.platform === "darwin" ? input.meta : input.control;
        const key = input.key.toLowerCase();
        const send = (k: string) => {
            e.preventDefault();
            if (!v.win.isDestroyed()) v.win.webContents.send("viewer:key", k);
        };
        if (mod && key === "f") return send("find");
        if (key === "f3") return send(input.shift ? "find-prev" : "find-next");
        if (mod && (key === "=" || key === "+")) return send("zoom-in");
        if (mod && key === "-") return send("zoom-out");
        if (mod && key === "0") return send("zoom-reset");
        if (mod && key === "s") return send("download");
        if (key === "f11") {
            e.preventDefault();
            v.win.setFullScreen(!v.win.isFullScreen());
            return;
        }
        if (key === "escape" && v.win.isFullScreen()) {
            e.preventDefault();
            v.win.setFullScreen(false);
            return;
        }
        if (mod && key === "w") {
            e.preventDefault();
            v.win.close();
            return;
        }
        if (mod && (key === "p" || key === "r")) e.preventDefault(); // no printing or reloading of attachments
    }

    private loadIntoViewer(v: Viewer, meta: PreviewFileMeta, bytes: Buffer, index: number): void {
        v.data = bytes;
        v.win.setTitle(`${meta.name} — Calyx Viewer`);
        this.setViewerState(v, {seq: v.state.seq + 1, status: "ready", message: "", file: meta, currentIndex: index});
        if (v.win.isMinimized()) v.win.restore();
        v.win.focus();
    }

    private setViewerState(v: Viewer, patch: Partial<ViewerState>): void {
        v.state = {...v.state, ...patch};
        if (!v.win.isDestroyed()) v.win.webContents.send("viewer:state", v.state);
    }

    private releaseViewer(id: number): void {
        const v = this.viewers.get(id);
        if (!v) return;
        if (v.awaitTimer) clearTimeout(v.awaitTimer);
        v.data = null;
        if (v.tempDir) this.removeNow(v.tempDir);
        this.viewers.delete(id);
        if (this.viewers.size === 0 && this.previewSession) {
            // In-memory partition; clear anyway so nothing lingers until quit.
            void this.previewSession.clearCache().catch(() => undefined);
            void this.previewSession.clearStorageData().catch(() => undefined);
        }
    }

    closeAll(): void {
        for (const v of [...this.viewers.values()]) if (!v.win.isDestroyed()) v.win.destroy();
    }

    pushTheme(): void {
        const theme = this.deps.theme();
        for (const v of this.viewers.values()) if (!v.win.isDestroyed()) v.win.webContents.send("viewer:theme", theme);
    }

    private async switchTo(v: Viewer, index: number): Promise<void> {
        const wc = v.source;
        if (v.ctxId === null || !wc || wc.isDestroyed() || index < 0 || index >= v.state.siblings.length) return;
        if (index === v.state.currentIndex && v.state.status === "ready") return;
        let ok = false;
        try {
            ok = (await wc.executeJavaScriptInIsolatedWorld(WORLD, [{code: `!!(window.__calyxAttach && window.__calyxAttach.trigger(${v.ctxId}, ${index}, ${JSON.stringify(v.key)}))`}], true)) === true;
        } catch {
            ok = false;
        }
        if (!ok) {
            this.setViewerState(v, {canSwitch: false, message: "Open the e-mail in Calyx again to view its other attachments."});
            return;
        }
        // The previous file stays shown until the next one arrives.
        this.setViewerState(v, {status: "loading", message: `Getting ${v.state.siblings[index]?.name ?? "the attachment"} from Proton…`, currentIndex: index});
        if (v.awaitTimer) clearTimeout(v.awaitTimer);
        v.awaitTimer = setTimeout(() => {
            if (v.state.status === "loading") this.setViewerState(v, {status: "error", message: "Proton did not provide the attachment. Check your connection and try again."});
        }, 90_000);
    }

    // ---------------------------------------------------------- temp files

    private ensureTempRoot(): string {
        const dir = this.tempRoot;
        fs.mkdirSync(dir, {recursive: true, mode: 0o700});
        if (!this.aclApplied) {
            this.aclApplied = true;
            if (process.platform === "win32" && process.env["USERNAME"]) {
                // Only the current user (and SYSTEM) may access preview temp files.
                const user = process.env["USERDOMAIN"] ? `${process.env["USERDOMAIN"]}\\${process.env["USERNAME"]}` : process.env["USERNAME"];
                execFile("icacls", [dir, "/inheritance:r", "/grant:r", `${user}:(OI)(CI)F`, "/grant:r", "*S-1-5-18:(OI)(CI)F", "/q"], {windowsHide: true}, (err) => {
                    if (err) log.warn("could not restrict preview temp folder", err.message);
                });
            } else {
                try {
                    fs.chmodSync(dir, 0o700);
                } catch {
                    /* ignore */
                }
            }
        }
        return dir;
    }

    private removeNow(p: string): void {
        try {
            fs.rmSync(p, {recursive: true, force: true, maxRetries: 2});
            this.pendingDeletes.delete(p);
        } catch {
            // Typically a file still held open by another application; retried later.
            this.pendingDeletes.add(p);
        }
    }

    /** Retry deletions that failed (e.g. a file an external app still had open). */
    retryPendingDeletes(): void {
        for (const p of [...this.pendingDeletes]) this.removeNow(p);
    }

    /** Remove temporary preview files that no open viewer is using. */
    clearUnusedTemp(): void {
        const root = this.tempRoot;
        if (!fs.existsSync(root)) return;
        const inUse = new Set([...this.viewers.values()].map((v) => v.tempDir).filter((d): d is string => !!d));
        for (const name of fs.readdirSync(root)) {
            const p = path.join(root, name);
            if (!inUse.has(p) && !name.startsWith("capture-")) this.removeNow(p);
        }
    }

    /** At quit: delete every temporary preview file. */
    shutdown(): void {
        this.closeAll();
        try {
            fs.rmSync(this.tempRoot, {recursive: true, force: true, maxRetries: 3});
        } catch (e) {
            log.warn("preview temp folder not fully removed at quit; it will be removed at next start", (e as Error).message);
        }
    }

    // ------------------------------------------------------------------ IPC

    private registerIpc(): void {
        const handle = (channel: string, fn: (v: Viewer, ...args: unknown[]) => unknown) =>
            ipcMain.handle(channel, async (event: IpcMainInvokeEvent, ...args: unknown[]) => {
                const v = this.viewers.get(event.sender.id);
                const frameUrl = event.senderFrame?.url ?? "";
                if (!v || v.win.webContents !== event.sender || !frameUrl.startsWith(`${VIEWER_ORIGIN}/`)) throw new Error("forbidden");
                return fn(v, ...args);
            });

        handle("viewer:init", (v) => ({state: v.state, theme: this.deps.theme(), platform: process.platform}));
        handle("viewer:file", (v) => {
            if (!v.data || !v.state.file) return null;
            // A copy for the renderer; the main process keeps its own until the window closes.
            return {meta: v.state.file, seq: v.state.seq, data: new Uint8Array(v.data)};
        });
        handle("viewer:switch", (v, index) => (typeof index === "number" && Number.isInteger(index) ? this.switchTo(v, index) : undefined));
        handle("viewer:download", async (v) => {
            if (!v.data || !v.state.file) return null;
            const saved = await this.deps.saveBytes(v.win, v.state.file.name, v.data, true);
            if (saved) this.saveDir = path.dirname(saved);
            return saved;
        });
        handle("viewer:reveal", (_v, file) => {
            if (typeof file === "string" && this.saveDir && path.dirname(file) === this.saveDir && fs.existsSync(file)) shell.showItemInFolder(file);
        });
        handle("viewer:open-external", async (v) => {
            const meta = v.state.file;
            if (!v.data || !meta || meta.dangerous) return false;
            if (!v.tempDir) v.tempDir = path.join(this.ensureTempRoot(), v.key);
            fs.mkdirSync(v.tempDir, {recursive: true, mode: 0o700});
            const file = path.join(v.tempDir, meta.name);
            await fs.promises.writeFile(file, v.data, {mode: 0o600});
            const err = testFlag("CALYX_TEST_NO_EXTERNAL") ? "" : await shell.openPath(file);
            if (err) {
                this.removeNow(file);
                throw new Error(err);
            }
            this.setViewerState(v, {openedExternally: true});
            return true;
        });
        handle("viewer:fullscreen", (v) => v.win.setFullScreen(!v.win.isFullScreen()));
        handle("viewer:open-link", async (v, href) => {
            if (typeof href !== "string" || href.length > 4096) return;
            let url: URL;
            try {
                url = new URL(href);
            } catch {
                return;
            }
            if (!["http:", "https:", "mailto:"].includes(url.protocol)) return;
            const r = await dialog.showMessageBox(v.win, {
                type: "question",
                buttons: ["Cancel", "Open in browser"],
                defaultId: 0,
                cancelId: 0,
                title: "Open link",
                message: "Open this link from the attachment in your browser?",
                detail: url.toString().slice(0, 600),
            });
            if (r.response === 1) openExternalSafely(url.toString());
        });
    }
}

const decodeDataUrl = (dataUrl: string): Buffer => {
    const comma = dataUrl.indexOf(",");
    return Buffer.from(comma >= 0 ? dataUrl.slice(comma + 1) : "", "base64");
};

/** Startup: remove preview temp files left by a crash or forced termination. */
export const cleanupPreviewTemp = (dataDir: string): void => {
    try {
        fs.rmSync(path.join(dataDir, PREVIEW_TEMP_DIR), {recursive: true, force: true, maxRetries: 2});
    } catch (e) {
        log.warn("could not remove leftover preview files", (e as Error).message);
    }
};
