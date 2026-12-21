/**
 * Right-click menu for text, links and pictures, the spell checker's languages,
 * and the hint that shows where a link leads.
 *
 * Proton draws its own menu on message rows and cancels the event there, so
 * this one only appears where there is something to copy, paste or correct.
 */

import {app, BrowserWindow, clipboard, Menu, type MenuItemConstructorOptions, type Session, type WebContents} from "electron";

import {SPELL_LANGUAGES, type Prefs} from "../shared/prefs.js";

/** Switch checking on or off and choose the dictionaries (macOS always uses its own). */
export const applySpelling = (s: Session, {spellcheck, spellLanguages}: Prefs["privacy"]): void => {
    if (spellcheck && process.platform !== "darwin") {
        const codes = SPELL_LANGUAGES.filter((l) => spellLanguages.includes(l.id)).flatMap((l) => l.codes);
        const available = s.availableSpellCheckerLanguages;
        const chosen = codes.filter((c) => available.includes(c));
        if (chosen.length) s.setSpellCheckerLanguages(chosen);
    }
    s.setSpellCheckerEnabled(spellcheck);
};

export interface TextMenuDeps {
    privacy: () => Prefs["privacy"];
    setPrivacy: (patch: Partial<Prefs["privacy"]>) => void;
    openLink: (url: string) => void;
    /** Links inside Proton's own app open in place, not in the browser. */
    isInApp: (url: string) => boolean;
}

type Item = MenuItemConstructorOptions;

export const mailAddress = (url: string): string => {
    const raw = url.slice("mailto:".length).split("?")[0] ?? "";
    try {
        return decodeURIComponent(raw);
    } catch {
        return raw;
    }
};

/** The menu for one right-click; exported for tests. */
export const textMenu = (contents: WebContents, p: Electron.ContextMenuParams, deps: TextMenuDeps): Item[] => {
    const groups: Item[][] = [];
    // Shown next to the label only; the page already handles the keys itself.
    const key = (accelerator: string) => ({accelerator, registerAccelerator: false});
    const password = p.formControlType === "input-password";

    if (p.misspelledWord) {
        groups.push([
            ...(p.dictionarySuggestions.length
                ? p.dictionarySuggestions.slice(0, 6).map((word): Item => ({label: word, click: () => contents.replaceMisspelling(word)}))
                : [{label: "No suggestions", enabled: false}]),
            {label: "Add to dictionary", click: () => void contents.session.addWordToSpellCheckerDictionary(p.misspelledWord)},
        ]);
    }
    if (/^mailto:/i.test(p.linkURL)) {
        groups.push([{label: "Copy address", click: () => void clipboard.writeText(mailAddress(p.linkURL))}]);
    } else if (/^https?:/i.test(p.linkURL)) {
        groups.push([
            ...(deps.isInApp(p.linkURL) ? [] : [{label: "Open link in browser", click: () => deps.openLink(p.linkURL)}]),
            {label: "Copy link", click: () => void clipboard.writeText(p.linkURL)},
        ]);
    }
    if (p.mediaType === "image" && p.hasImageContents) groups.push([{label: "Copy picture", click: () => contents.copyImageAt(p.x, p.y)}]);
    if (p.isEditable) {
        groups.push([
            {label: "Cut", ...key("CmdOrCtrl+X"), enabled: p.editFlags.canCut && !!p.selectionText, click: () => contents.cut()},
            {label: "Copy", ...key("CmdOrCtrl+C"), enabled: p.editFlags.canCopy && !!p.selectionText, click: () => contents.copy()},
            {label: "Paste", ...key("CmdOrCtrl+V"), enabled: p.editFlags.canPaste, click: () => contents.paste()},
            ...(p.editFlags.canEditRichly ? [{label: "Paste without formatting", ...key("CmdOrCtrl+Shift+V"), enabled: p.editFlags.canPaste, click: () => contents.pasteAndMatchStyle()}] : []),
            {label: "Select all", ...key("CmdOrCtrl+A"), click: () => contents.selectAll()},
        ]);
        if (!password) {
            const {spellcheck, spellLanguages} = deps.privacy();
            const languages: Item[] =
                process.platform === "darwin"
                    ? []
                    : [
                          {type: "separator"},
                          ...SPELL_LANGUAGES.map((l): Item => {
                              const on = spellLanguages.includes(l.id);
                              return {
                                  label: l.label,
                                  type: "checkbox",
                                  checked: on,
                                  enabled: spellcheck && l.id !== "en",
                                  click: () => deps.setPrivacy({spellLanguages: on ? spellLanguages.filter((x) => x !== l.id) : [...spellLanguages, l.id]}),
                              };
                          }),
                      ];
            groups.push([{label: "Spelling", submenu: [{label: "Check spelling", type: "checkbox", checked: spellcheck, click: () => deps.setPrivacy({spellcheck: !spellcheck})}, ...languages]}]);
        }
    } else if (p.selectionText.trim()) {
        groups.push([
            {label: "Copy", ...key("CmdOrCtrl+C"), click: () => contents.copy()},
            {label: "Select all", ...key("CmdOrCtrl+A"), click: () => contents.selectAll()},
        ]);
    }
    return groups.flatMap((g, i) => (i ? [{type: "separator"} as Item, ...g] : g));
};

export const installTextMenus = (deps: TextMenuDeps): void => {
    app.on("web-contents-created", (_event, contents) => {
        contents.on("context-menu", (_e, params) => {
            const items = textMenu(contents, params, deps);
            const window = BrowserWindow.fromWebContents(contents) ?? BrowserWindow.getFocusedWindow() ?? undefined;
            if (items.length) Menu.buildFromTemplate(items).popup({...(window ? {window} : {}), ...(params.frame ? {frame: params.frame} : {})});
        });
    });
};

// ------------------------------------------------------------- link hints

const HINT_WORLD = 1005;

/** The hint's text for a link, or null when none is shown (Proton's own app links, other schemes). */
export const linkHintText = (url: string, isInApp: (url: string) => boolean): string | null => {
    if (/^mailto:/i.test(url)) return null;
    if (!/^https?:\/\//i.test(url) || isInApp(url)) return null;
    let shown = url;
    try {
        // Show the address as the browser would open it (punycode host makes look-alike domains visible).
        shown = new URL(url).toString();
    } catch {
        return null;
    }
    return `${shown.length > 300 ? `${shown.slice(0, 300)}…` : shown}  ·  Click to open in your browser`;
};

/** Isolated-world script that shows or hides the hint in the page's lower left corner. */
const hintCode = (text: string | null): string => `(() => {
  let el = document.getElementById("calyx-link-hint");
  const text = ${JSON.stringify(text)};
  if (!text) { if (el) el.style.setProperty("display", "none", "important"); return; }
  if (!el) {
    el = document.createElement("div");
    el.id = "calyx-link-hint";
    el.setAttribute("aria-hidden", "true");
    const css = { all: "initial", position: "fixed", left: "8px", bottom: "8px", "z-index": "2147483647", "max-width": "min(70vw, 900px)",
      overflow: "hidden", "text-overflow": "ellipsis", "white-space": "nowrap", padding: "4px 10px", "border-radius": "6px",
      background: "rgba(30, 30, 30, .92)", color: "#fff", font: "12px/1.4 system-ui, 'Segoe UI', sans-serif",
      "box-shadow": "0 2px 8px rgba(0, 0, 0, .25)", "pointer-events": "none" };
    for (const [k, v] of Object.entries(css)) el.style.setProperty(k, v, "important");
    document.documentElement.append(el);
  }
  el.textContent = text;
  el.style.setProperty("display", "block", "important");
})()`;

export const attachLinkHints = (wc: WebContents, deps: {enabled: () => boolean; isInApp: (url: string) => boolean}): void => {
    let shown = false;
    wc.on("update-target-url", (_e, url) => {
        const text = deps.enabled() ? linkHintText(url, deps.isInApp) : null;
        if (!text && !shown) return;
        shown = !!text;
        if (wc.isDestroyed()) return;
        wc.executeJavaScriptInIsolatedWorld(HINT_WORLD, [{code: hintCode(text)}], false).catch(() => undefined);
    });
};
