/**
 * Mailbox helper (Windows and Linux): real dates in the message list, double-click
 * to open a message in its own window, and a wider list / reading-pane separator.
 *
 * Like the attachment helper, it runs in an isolated world (1004): Proton's own
 * scripts cannot see or call it, and it cannot call Proton's. It only
 *  - reads the full date Proton already puts on each list date (<time datetime>) and
 *    writes a short label into a data attribute that Calyx's CSS displays;
 *  - reads the message ID of a double-clicked list row;
 *  - sets the list width (a CSS variable) while the separator is dragged.
 * It reads no subjects, senders or message text, keeps nothing and sends nothing
 * over the network. Messages to Calyx go through console-message with a per-run
 * random prefix, and are validated here.
 */

import crypto from "node:crypto";
import {BrowserWindow, type WebContents} from "electron";

import {mailboxExtras, type Prefs} from "../shared/prefs.js";
import {createLogger} from "./logger.js";

const log = createLogger("mailbox");
const WORLD = 1004;
const ID_RE = /^[A-Za-z0-9_=-]{8,200}$/;

interface HelperConfig {
    nonce: string;
    dates: boolean;
    dbl: boolean;
    resize: boolean;
    ratio: number | null;
}

/** The page script. Kept as a plain function so it can be serialised; it must not close over anything. */
function helper(cfg: HelperConfig): void {
    type Win = Window & {__calyxMailbox?: {update: (c: HelperConfig) => void}};
    const w = window as Win;
    if (w.__calyxMailbox) {
        w.__calyxMailbox.update(cfg);
        return;
    }
    let st = cfg;
    const send = (data: Record<string, unknown>) => console.debug(st.nonce + JSON.stringify(data));

    // ----- dates
    const parse = (s: string | null): Date | null => {
        if (!s) return null;
        const t = s
            .replace(/\b(\d{1,2})(st|nd|rd|th)\b/g, "$1")
            .replace(/\s+at\s+/, " ")
            .replace(/,/g, " ")
            .replace(/\s+/g, " ")
            .trim();
        const d = new Date(t);
        return isNaN(d.getTime()) || d.getFullYear() < 1990 ? null : d;
    };
    const label = (d: Date): string | null => {
        const now = new Date();
        if (d.toDateString() === now.toDateString()) return null; // today: keep Proton's time
        const opts: Intl.DateTimeFormatOptions = d.getFullYear() === now.getFullYear() ? {day: "numeric", month: "short"} : {day: "numeric", month: "short", year: "numeric"};
        return new Intl.DateTimeFormat(undefined, opts).format(d);
    };
    const applyDates = () => {
        for (const t of Array.from(document.querySelectorAll<HTMLTimeElement>('time[data-testid="item-date-simple"]'))) {
            const text = st.dates ? (() => {
                const d = parse(t.getAttribute("datetime"));
                return d ? label(d) : null;
            })() : null;
            if (text) {
                if (t.getAttribute("data-calyx-date") !== text) t.setAttribute("data-calyx-date", text);
            } else if (t.hasAttribute("data-calyx-date")) t.removeAttribute("data-calyx-date");
        }
    };

    // ----- separator
    const listWrapper = (): HTMLElement | null => {
        for (const el of Array.from(document.querySelectorAll<HTMLElement>('[data-testid="resizable-wrapper"]'))) {
            if (el.querySelector(".resize-area-button") && el.querySelector(".enhanced-list-container, .items-column-list, [data-element-id]")) return el;
        }
        return null;
    };
    const setRatio = (wrap: HTMLElement | null, ratio: number | null) => {
        if (wrap && ratio !== null && st.resize) {
            document.documentElement.style.setProperty("--calyx-list-width", `clamp(240px, ${(ratio * 100).toFixed(2)}%, calc(100% - 320px))`);
            if (!wrap.hasAttribute("data-calyx-width")) wrap.setAttribute("data-calyx-width", "");
        } else {
            for (const el of Array.from(document.querySelectorAll("[data-calyx-width]"))) el.removeAttribute("data-calyx-width");
        }
    };
    let drag: {wrap: HTMLElement; host: HTMLElement; startX: number; startW: number; ratio: number} | null = null;
    window.addEventListener(
        "mousedown",
        (e) => {
            if (!st.resize || e.button !== 0) return;
            const btn = (e.target as Element | null)?.closest?.(".resize-area-button");
            const wrap = btn?.closest<HTMLElement>('[data-testid="resizable-wrapper"]');
            if (!wrap || wrap !== listWrapper() || !wrap.parentElement) return;
            e.preventDefault();
            e.stopImmediatePropagation();
            const startW = wrap.getBoundingClientRect().width;
            drag = {wrap, host: wrap.parentElement, startX: e.clientX, startW, ratio: startW / Math.max(1, wrap.parentElement.getBoundingClientRect().width)};
            document.body.setAttribute("data-calyx-resizing", "");
        },
        true,
    );
    window.addEventListener(
        "mousemove",
        (e) => {
            if (!drag) return;
            e.preventDefault();
            const total = Math.max(1, drag.host.getBoundingClientRect().width);
            const width = Math.min(total - 320, Math.max(240, drag.startW + e.clientX - drag.startX));
            drag.ratio = Math.min(0.9, Math.max(0.1, width / total));
            setRatio(drag.wrap, drag.ratio);
        },
        true,
    );
    window.addEventListener(
        "mouseup",
        () => {
            if (!drag) return;
            document.body.removeAttribute("data-calyx-resizing");
            st = {...st, ratio: drag.ratio};
            send({type: "ratio", ratio: drag.ratio});
            drag = null;
        },
        true,
    );

    // ----- double-click
    document.addEventListener(
        "dblclick",
        (e) => {
            const target = e.target as Element | null;
            if (target?.closest?.(".resize-area-button")) {
                // Proton resets its width on double-click; drop Calyx's width too.
                st = {...st, ratio: null};
                setRatio(null, null);
                send({type: "ratio", ratio: null});
                return;
            }
            if (!st.dbl || !target?.closest) return;
            const item = target.closest('[data-shortcut-target="item-container"][data-element-id]');
            if (!item || target.closest("button, input, a, label, [role='checkbox']")) return;
            send({type: "open", id: item.getAttribute("data-element-id"), path: location.pathname});
        },
        true,
    );

    // ----- keep up with Proton's re-renders
    let timer = 0;
    const schedule = () => {
        if (timer) return;
        timer = window.setTimeout(() => {
            timer = 0;
            applyDates();
            if (!drag) setRatio(listWrapper(), st.ratio);
        }, 60);
    };
    new MutationObserver(schedule).observe(document.documentElement, {subtree: true, childList: true, attributes: true, attributeFilter: ["datetime"]});
    window.setInterval(applyDates, 60_000); // today → date at midnight
    w.__calyxMailbox = {
        update: (c) => {
            st = c;
            applyDates();
            setRatio(listWrapper(), st.ratio);
        },
    };
    schedule();
}

export interface MailboxDeps {
    prefs: () => Prefs;
    setListRatio: (ratio: number | null) => void;
    safeMode: () => boolean;
    /** Create a hardened window for a Proton page (same session and protections as the mailbox). */
    createReaderWindow: (url: string) => BrowserWindow;
}

/** Build the reader-window URL from the page path and the message ID. Exported for tests. */
export const readerUrl = (pagePath: unknown, id: unknown): string | null => {
    if (typeof pagePath !== "string" || typeof id !== "string" || !ID_RE.test(id)) return null;
    const segs = pagePath.split("/").filter(Boolean);
    let prefix = "";
    if (segs[0] === "u" && /^\d{1,2}$/.test(segs[1] ?? "")) {
        prefix = `/u/${segs[1]}`;
        segs.splice(0, 2);
    }
    const labelSeg = segs[0];
    if (!labelSeg || !/^[A-Za-z0-9_=-]{1,200}$/.test(labelSeg)) return null;
    return `https://mail.proton.me${prefix}/${labelSeg}/${id}`;
};

/** CSS for a reader window: only the message, without sidebar, top bar and list. */
const READER_CSS = [
    "aside.sidebar, header.header, .resize-area-container { display: none !important; }",
    '[data-testid="resizable-wrapper"]:has(.enhanced-list-container, .items-column-list, [data-element-id]) { display: none !important; }',
].join("\n");

export class MailboxHelper {
    private readonly nonce = `calyx-mbx-${crypto.randomUUID()}:`;
    private readonly attached = new Set<WebContents>();
    private readonly readers = new Map<string, BrowserWindow>();

    constructor(private readonly deps: MailboxDeps) {}

    private config(reader: boolean): HelperConfig {
        const x = mailboxExtras(this.deps.prefs(), process.platform);
        const off = this.deps.safeMode();
        return {
            nonce: this.nonce,
            dates: x.listDates && !off,
            dbl: x.doubleClickWindow && !off && !reader,
            resize: x.wideResize && !off && !reader,
            ratio: this.deps.prefs().layout.listRatio,
        };
    }

    private inject(wc: WebContents, reader: boolean): void {
        if (wc.isDestroyed() || process.platform === "darwin") return;
        try {
            if (new URL(wc.getURL()).hostname !== "mail.proton.me") return;
        } catch {
            return;
        }
        const code = `(${helper.toString()})(${JSON.stringify(this.config(reader))})`;
        wc.executeJavaScriptInIsolatedWorld(WORLD, [{code}], false).catch(() => undefined);
    }

    attach(wc: WebContents, reader = false): void {
        if (process.platform === "darwin") return;
        this.attached.add(wc);
        wc.once("destroyed", () => this.attached.delete(wc));
        wc.on("dom-ready", () => this.inject(wc, reader));
        wc.on("did-navigate-in-page", (_e, _url, isMainFrame) => {
            if (isMainFrame) this.inject(wc, reader);
        });
        wc.on("console-message", (...args: unknown[]) => {
            const first = args[0] as {message?: unknown} | undefined;
            const message = typeof first?.message === "string" ? first.message : typeof args[2] === "string" ? args[2] : "";
            if (!message.startsWith(this.nonce)) return;
            let data: {type?: unknown; ratio?: unknown; id?: unknown; path?: unknown};
            try {
                data = JSON.parse(message.slice(this.nonce.length)) as typeof data;
            } catch {
                return;
            }
            if (data.type === "ratio") {
                const r = data.ratio === null ? null : typeof data.ratio === "number" && data.ratio >= 0.1 && data.ratio <= 0.9 ? data.ratio : undefined;
                if (r !== undefined) this.deps.setListRatio(r);
            } else if (data.type === "open" && !reader && this.config(false).dbl) {
                this.openReader(readerUrl(data.path, data.id), data.id as string);
            }
        });
    }

    /** Push changed preferences to every open mailbox page. */
    refresh(): void {
        for (const wc of this.attached) this.inject(wc, this.isReader(wc));
    }

    private isReader(wc: WebContents): boolean {
        for (const w of this.readers.values()) if (!w.isDestroyed() && w.webContents === wc) return true;
        return false;
    }

    private openReader(url: string | null, id: string): void {
        if (!url) return;
        const existing = this.readers.get(id);
        if (existing && !existing.isDestroyed()) {
            if (existing.isMinimized()) existing.restore();
            existing.focus();
            return;
        }
        const win = this.deps.createReaderWindow(url);
        this.readers.set(id, win);
        win.on("closed", () => this.readers.delete(id));
        const wc = win.webContents;
        wc.on("dom-ready", () => void wc.insertCSS(READER_CSS, {cssOrigin: "author"}).catch(() => undefined));
        // If the message is moved or deleted, Proton leaves it: close the window then.
        wc.on("did-navigate-in-page", (_e, next, isMainFrame) => {
            if (isMainFrame && !next.includes(id)) win.close();
        });
        this.attach(wc, true);
        log.info("opened message window");
        void win.loadURL(url);
    }

    closeAll(): void {
        for (const w of this.readers.values()) if (!w.isDestroyed()) w.close();
    }
}
