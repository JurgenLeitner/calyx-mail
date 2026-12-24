/**
 * New messages from outside Proton's page: e-mail links, files from Explorer or the
 * desktop icon, and files dropped on the mailbox.
 *
 * Proton's page listens for `open-composer-with-mailto` on its document and has an
 * ordinary file field in every composer; a script in isolated world 1007 uses both, so
 * Proton's own code opens the message, checks the limits, encrypts and uploads.
 * Dropped files never leave the page's process. Files named on the command line are put
 * into the same field through Chromium's in-process debugger (what a file dialog does;
 * no port is opened), so Calyx neither reads nor copies them.
 *
 * Calyx only prepares the message. Sending stays with the user.
 */

import fs from "node:fs";
import type {WebContents} from "electron";

import type {ShellToast} from "../shared/ipc.js";
import {MAX_FILES, type LaunchRequest} from "./launch-args.js";
import {createLogger} from "./logger.js";

const log = createLogger("send");
const WORLD = 1007;
const MARK = "data-calyx-attach";

/** Explorer starts one Calyx per selected file; wait this long for the next before opening the message. */
const GATHER_MS = 1200;
const READY_POLL_MS = 500;
const SIGN_IN_HINT_MS = 10_000;
const GIVE_UP_MS = 30 * 60_000;

/** Runs in the page's isolated world. Installs once; safe to run again. */
export const sendScript = (): string => `(() => {
  if (window.__calyxSend) return "present";
  const INPUT = 'input[type="file"][data-testid="composer-attachments-button"]';
  // Proton's New message button: there once the mailbox (not the sign-in or loading page) is up.
  const compose = () => { const b = document.querySelector('[data-testid="sidebar:compose"]'); return b && !b.closest('[aria-busy="true"]') ? b : null; };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const inputs = () => Array.from(document.querySelectorAll(INPUT));

  // The file field of a composer that was not there before, once Proton has enabled it.
  const waitNew = async (before, ms) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const fresh = inputs().find((i) => !before.has(i.closest("section.composer") || i));
      if (fresh && !fresh.disabled) return fresh;
      await sleep(100);
    }
    return null;
  };
  const open = async (mailto) => {
    if (!compose()) return null;
    const before = new Set(inputs().map((i) => i.closest("section.composer") || i));
    document.dispatchEvent(new CustomEvent("open-composer-with-mailto", { detail: mailto ? { mailto } : {} }));
    let input = await waitNew(before, 6000);
    if (!input && document.querySelectorAll("section.composer").length <= before.size) {
      // Proton no longer listens for the event: use its own button or link format.
      if (mailto) location.hash = "mailto=" + encodeURIComponent(mailto);
      else { const b = compose(); if (b) b.click(); }
      input = await waitNew(before, 6000);
    }
    return input;
  };

  let busy = Promise.resolve();
  const inTurn = (fn) => { const p = busy.then(fn, fn); busy = p.catch(() => undefined); return p; };

  // ---- files dropped on the mailbox
  let sheet = null, note = null, timer = 0;
  const label = (text) => {
    const el = document.createElement("div");
    el.setAttribute("aria-hidden", "true");
    el.dataset.calyxDrop = "";
    Object.assign(el.style, { position: "fixed", inset: "12px", zIndex: "2147483000", pointerEvents: "none", display: "flex", alignItems: "center", justifyContent: "center", border: "2px dashed var(--interaction-norm, #6d4aff)", borderRadius: "14px", background: "color-mix(in srgb, var(--background-norm, #fff) 88%, transparent)", color: "var(--text-norm, #222)", font: "600 18px/1.4 system-ui, sans-serif" });
    el.textContent = text;
    return el;
  };
  const hide = () => { clearTimeout(timer); if (sheet) { sheet.remove(); sheet = null; } };
  const show = () => {
    if (!sheet) { sheet = label("Drop to attach to a new message"); document.body.append(sheet); }
    // dragover repeats while the pointer is here; when it stops, the drag has left or was cancelled.
    clearTimeout(timer);
    timer = setTimeout(hide, 600);
  };
  const say = (text) => {
    if (note) note.remove();
    const el = note = label(text);
    el.setAttribute("role", "status");
    el.removeAttribute("aria-hidden");
    Object.assign(el.style, { inset: "auto 0 32px 0", margin: "0 auto", width: "fit-content", maxWidth: "80%", padding: "10px 18px", borderStyle: "solid", fontSize: "14px" });
    document.body.append(el);
    setTimeout(() => el.remove(), 6000);
  };
  // Composers and dialogs (contact import, for example) keep Proton's own handling.
  const ours = (e) => {
    const dt = e.dataTransfer;
    if (!dt || !Array.from(dt.types).includes("Files") || !compose()) return false;
    const t = e.target && e.target.nodeType === 1 ? e.target : e.target && e.target.parentElement;
    return !(t && t.closest('.composer, dialog, [role="dialog"], input[type="file"]'));
  };
  const over = (e) => {
    if (!ours(e)) { hide(); return; }
    e.preventDefault();
    e.stopImmediatePropagation();
    e.dataTransfer.dropEffect = "copy";
    show();
  };
  window.addEventListener("dragenter", over, true);
  window.addEventListener("dragover", over, true);
  window.addEventListener("drop", (e) => {
    hide();
    if (!ours(e)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const files = [];
    let folders = 0;
    for (const item of Array.from(e.dataTransfer.items)) {
      if (item.kind !== "file") continue;
      const entry = item.webkitGetAsEntry ? item.webkitGetAsEntry() : null;
      if (entry && entry.isDirectory) { folders++; continue; }
      const f = item.getAsFile();
      if (f) files.push(f);
    }
    if (!files.length) { if (folders) say("Folders can't be attached. Zip the folder first."); return; }
    void inTurn(async () => {
      const input = await open(null);
      if (!input) { say("Proton did not open a new message. Close a message you are writing and try again."); return; }
      const dt = new DataTransfer();
      for (const f of files) dt.items.add(f);
      input.files = dt.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
      if (folders) say("Folders can't be attached, so only the files were added.");
    });
  }, true);

  // ---- used by Calyx's main process
  window.__calyxSend = {
    ready: () => !!compose(),
    /** Open a message; with a token, mark its file field so the files can be put into it. */
    open: (mailto, token) => inTurn(async () => {
      const input = await open(mailto);
      if (!input) return false;
      if (token) input.setAttribute("${MARK}", token);
      return true;
    }),
    done: (token) => { for (const el of document.querySelectorAll('[${MARK}="' + token + '"]')) el.removeAttribute("${MARK}"); },
  };
  return "installed";
})()`;

export interface SendDeps {
    contents: () => WebContents | null;
    /** Bring the mailbox to the front (window shown, settings closed). */
    reveal: () => void;
    toast: (t: ShellToast) => void;
}

export class SendService {
    private readonly gathered = new Set<string>();
    private timer: NodeJS.Timeout | null = null;
    private chain: Promise<void> = Promise.resolve();
    private counter = 0;

    constructor(private readonly deps: SendDeps) {}

    /** Install the drop handling in the mailbox page. */
    attach(wc: WebContents): void {
        const inject = () => void this.run(wc, sendScript());
        wc.on("dom-ready", inject);
        wc.on("did-navigate-in-page", inject);
    }

    handle(req: LaunchRequest): void {
        if (req.mailto) this.enqueue(req.mailto, []);
        if (!req.files.length) return;
        for (const f of req.files) this.gathered.add(f);
        if (this.timer) clearTimeout(this.timer);
        this.timer = setTimeout(() => {
            this.timer = null;
            const files = [...this.gathered];
            this.gathered.clear();
            this.enqueue(null, files);
        }, GATHER_MS);
    }

    private enqueue(mailto: string | null, files: string[]): void {
        this.chain = this.chain.then(() => this.start(mailto, files)).catch((e) => log.warn("message could not be prepared", (e as Error).message));
    }

    private async start(mailto: string | null, wanted: string[]): Promise<void> {
        const files = wanted.length ? await this.usable(wanted) : [];
        if (!mailto && !files.length) return;
        this.deps.reveal();
        const wc = await this.whenReady();
        if (!wc) return;
        this.deps.reveal();
        const token = files.length ? `c${++this.counter}` : "";
        const opened = await this.run(wc, `window.__calyxSend.open(${JSON.stringify(mailto)}, ${JSON.stringify(token)})`);
        if (opened !== true) {
            this.deps.toast({kind: "warning", message: "Proton did not open a new message. Close a message you are writing and try again."});
            return;
        }
        if (!files.length) return;
        try {
            await this.fill(wc, token, files);
        } catch (e) {
            log.warn("files could not be attached", (e as Error).message);
            this.deps.toast({kind: "error", message: "The file could not be attached. Drag it into the message instead."});
        } finally {
            void this.run(wc, `window.__calyxSend?.done(${JSON.stringify(token)})`);
        }
    }

    /** Regular files that can be read; tells the user about the rest. */
    private async usable(paths: string[]): Promise<string[]> {
        const ok: string[] = [];
        let folders = 0;
        let missing = 0;
        for (const p of paths) {
            try {
                const st = await fs.promises.stat(p);
                if (st.isDirectory()) folders++;
                else if (st.isFile()) {
                    await fs.promises.access(p, fs.constants.R_OK);
                    ok.push(p);
                } else missing++;
            } catch {
                missing++;
            }
        }
        if (folders || missing || ok.length > MAX_FILES) {
            this.deps.reveal();
            const message = ok.length > MAX_FILES ? `Proton allows ${MAX_FILES} attachments, so only the first ${MAX_FILES} files were added.` : folders ? "Folders can't be attached. Zip the folder first." : missing === 1 ? "A file could not be read, so it was not attached." : `${missing} files could not be read, so they were not attached.`;
            this.deps.toast({kind: "warning", message});
        }
        return ok.slice(0, MAX_FILES);
    }

    /** Wait for the signed-in mailbox (starting up, signing in, reloading). */
    private async whenReady(): Promise<WebContents | null> {
        const begun = Date.now();
        let hinted = false;
        while (Date.now() - begun < GIVE_UP_MS) {
            const wc = this.deps.contents();
            if (wc && !wc.isDestroyed() && isMailPage(wc) && (await this.run(wc, `${sendScript()}; window.__calyxSend.ready()`)) === true) return wc;
            if (!hinted && Date.now() - begun > SIGN_IN_HINT_MS) {
                hinted = true;
                this.deps.toast({kind: "info", message: "Your new message will open once you are signed in to Proton."});
            }
            await new Promise((r) => setTimeout(r, READY_POLL_MS));
        }
        log.warn("gave up waiting for the mailbox");
        return null;
    }

    private async fill(wc: WebContents, token: string, files: string[]): Promise<void> {
        const dbg = wc.debugger;
        const own = !dbg.isAttached();
        if (own) dbg.attach("1.3");
        try {
            const {root} = (await dbg.sendCommand("DOM.getDocument", {depth: 0})) as {root: {nodeId: number}};
            const {nodeId} = (await dbg.sendCommand("DOM.querySelector", {nodeId: root.nodeId, selector: `input[type="file"][${MARK}="${token}"]`})) as {nodeId: number};
            if (!nodeId) throw new Error("file field not found");
            await dbg.sendCommand("DOM.setFileInputFiles", {nodeId, files});
        } finally {
            if (own && !wc.isDestroyed() && dbg.isAttached()) dbg.detach();
        }
    }

    private async run(wc: WebContents, code: string): Promise<unknown> {
        if (wc.isDestroyed() || !isMailPage(wc)) return undefined;
        try {
            return await wc.executeJavaScriptInIsolatedWorld(WORLD, [{code}], false);
        } catch {
            return undefined; // the page navigated away meanwhile
        }
    }
}

const isMailPage = (wc: WebContents): boolean => {
    try {
        return new URL(wc.getURL()).hostname === "mail.proton.me";
    } catch {
        return false;
    }
};
