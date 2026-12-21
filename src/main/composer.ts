/**
 * Pasted text in Proton's composer takes the user's chosen font and size.
 *
 * Proton's composer is a Rooster editor in a same-origin iframe
 * (`iframe[data-testid="rooster-iframe"]`, editor `#rooster-editor`). A script in
 * isolated world 1006 listens for paste there in the capture phase, before Rooster.
 * It restyles a copy of the clipboard's HTML (or turns plain text into HTML),
 * then hands that to Rooster as an ordinary paste event, so Proton's own paste
 * handling (sanitising, links, images, undo) still runs. Pastes that carry files
 * (pictures) are left to Proton untouched. Nothing leaves the page.
 */

import type {WebContents} from "electron";

import {PASTE_FONTS, type Prefs} from "../shared/prefs.js";

const WORLD = 1006;

export interface PasteStyle {
    mode: Prefs["composer"]["paste"];
    font: string;
    size: number;
}

export const pasteStyle = (c: Prefs["composer"]): PasteStyle => ({
    mode: c.paste,
    font: PASTE_FONTS.find((f) => f.id === c.pasteFont)?.css ?? PASTE_FONTS[0].css,
    size: c.pasteSize,
});

/** Runs in the page's isolated world: install once, update the settings on every call. */
export const pasteScript = (style: PasteStyle): string => `(() => {
  const cfg = ${JSON.stringify(style)};
  const st = window.__calyxPaste;
  if (st) { st.cfg = cfg; return "updated"; }
  const s = window.__calyxPaste = { cfg, docs: new WeakSet() };

  const BLOCKS = new Set(["P", "DIV", "LI", "UL", "OL", "TD", "TH", "TABLE", "BLOCKQUOTE", "H1", "H2", "H3", "H4", "H5", "H6", "PRE", "SECTION", "ARTICLE"]);
  const esc = (t) => t.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
  const decl = (c) => "font-family: " + c.font.replace(/[;"<>{}]/g, "") + "; font-size: " + Number(c.size) + "px";

  const fromText = (c, text) => text.replace(/\\r\\n?/g, "\\n").split("\\n")
    .map((line) => '<div style="' + decl(c) + '">' + (line ? esc(line).replace(/\\t/g, "&#9;").replace(/ {2}/g, " &nbsp;") : "<br>") + "</div>").join("");

  const fromHtml = (c, html) => {
    const doc = new DOMParser().parseFromString(html, "text/html");
    for (const el of Array.from(doc.querySelectorAll("style, script, meta, link, title, template, object, embed"))) el.remove();
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_COMMENT);
    const comments = [];
    while (walker.nextNode()) comments.push(walker.currentNode);
    for (const n of comments) n.remove();
    for (const el of Array.from(doc.body.querySelectorAll("*"))) {
      el.removeAttribute("class");
      if (el.tagName === "FONT") { el.removeAttribute("face"); el.removeAttribute("size"); }
      if (el.style) {
        for (const p of ["font", "font-family", "font-size", "line-height"]) el.style.removeProperty(p);
        // Office's own list and font hints would bring the old font back.
        for (const p of Array.from(el.style)) if (p.startsWith("mso-")) el.style.removeProperty(p);
        if (BLOCKS.has(el.tagName) || el.tagName === "SPAN" || el.tagName === "A" || el.tagName === "FONT") {
          el.style.setProperty("font-family", c.font);
          el.style.setProperty("font-size", Number(c.size) + "px");
        }
        if (!el.getAttribute("style")) el.removeAttribute("style");
      }
    }
    // Loose text at the top level gets a wrapper so it takes the font too.
    const out = doc.createElement("div");
    out.setAttribute("style", decl(c));
    out.append(...Array.from(doc.body.childNodes));
    return out.outerHTML;
  };

  const hook = (frame) => {
    let doc = null;
    try { doc = frame.contentDocument; } catch { return false; }
    if (!doc || s.docs.has(doc)) return !!doc;
    const editor = doc.getElementById("rooster-editor");
    if (!editor) return false;
    s.docs.add(doc);
    doc.addEventListener("paste", (e) => {
      const c = s.cfg;
      if (c.mode === "original" || !e.isTrusted) return;
      const target = e.target;
      if (!target || !editor.contains(target)) return;
      const dt = e.clipboardData;
      if (!dt || Array.from(dt.items).some((i) => i.kind === "file")) return;
      const text = dt.getData("text/plain");
      const html = c.mode === "font" ? dt.getData("text/html") : "";
      if (!text && !html) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const out = new DataTransfer();
      out.setData("text/html", html ? fromHtml(c, html) : fromText(c, text));
      out.setData("text/plain", text);
      (target.nodeType === 1 ? target : target.parentElement).dispatchEvent(new ClipboardEvent("paste", { clipboardData: out, bubbles: true, cancelable: true }));
    }, true);
    return true;
  };

  // Proton creates the composer frame first and writes the editor into it a moment later.
  const watch = (frame) => {
    if (frame.__calyxWatched) return;
    frame.__calyxWatched = true;
    let tries = 0;
    const attempt = () => { if (!hook(frame) && ++tries < 40 && frame.isConnected) setTimeout(attempt, 250); };
    frame.addEventListener("load", () => { tries = 0; attempt(); });
    attempt();
  };
  let queued = false;
  const scan = () => {
    queued = false;
    for (const f of Array.from(document.querySelectorAll('iframe[data-testid="rooster-iframe"]'))) watch(f);
  };
  new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(scan); } }).observe(document.documentElement, { childList: true, subtree: true });
  scan();
  return "installed";
})()`;

/** Install in a Proton page and keep it up to date with the preferences. */
export class ComposerPaste {
    private readonly pages = new Set<WebContents>();

    constructor(private readonly style: () => PasteStyle) {}

    attach(wc: WebContents): void {
        this.pages.add(wc);
        wc.once("destroyed", () => this.pages.delete(wc));
        const apply = () => this.inject(wc);
        wc.on("dom-ready", apply);
        wc.on("did-navigate-in-page", apply);
    }

    refresh(): void {
        for (const wc of this.pages) this.inject(wc);
    }

    private inject(wc: WebContents): void {
        if (wc.isDestroyed()) return;
        let host = "";
        try {
            host = new URL(wc.getURL()).hostname;
        } catch {
            return;
        }
        if (host !== "mail.proton.me") return;
        wc.executeJavaScriptInIsolatedWorld(WORLD, [{code: pasteScript(this.style())}], false).catch(() => undefined);
    }
}
