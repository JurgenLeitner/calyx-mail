/** Shell entry: title bar, status screens, toasts, unread badge. */

import type {ShellState, ShellTheme, ShellToast} from "../shared/ipc.js";
import {localiseTitles, platformKeys} from "../shared/keys.js";
import {action, bridge, h, invoke} from "./dom.js";
import {setIcon} from "./icons.js";
import {SettingsPanel} from "./settings.js";

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

const root = document.documentElement;
const settings = new SettingsPanel($("settings-nav"), $("settings-body"));
let state: ShellState | null = null;
let lastBadge = -1;

// ------------------------------------------------------------------ icons & buttons

setIcon($("brand-mark"), "brand");
setIcon($("btn-sidebar"), "sidebar");
setIcon($("btn-reload"), "reload");
setIcon($("btn-back"), "back");
setIcon($("btn-settings"), "settings");
setIcon($("btn-theme"), "moon");

$("btn-sidebar").addEventListener("click", () => void action("toggle-sidebar"));
$("btn-reload").addEventListener("click", () => void action("reload"));
$("btn-theme").addEventListener("click", () => void action("toggle-theme-mode"));
$("btn-settings").addEventListener("click", () => void action(state?.settingsOpen ? "close-settings" : "open-settings"));
$("btn-back").addEventListener("click", () => void action("go-back"));
$("chip-safe").addEventListener("click", () => void action("exit-safe-mode"));
$("chip-degraded").addEventListener("click", () => {
    void action("open-settings").then(() => settings.showSection("mailbox"));
});
$("chip-storage").addEventListener("click", () => {
    void action("open-settings").then(() => settings.showSection("storage"));
});
$("status-retry").addEventListener("click", () => void action("reload"));
$("status-safe").addEventListener("click", () => {
    void action("enter-safe-mode").then(() => action("reload"));
});

// ------------------------------------------------------------------ theme

const applyTheme = (t: ShellTheme): void => {
    for (const [k, v] of Object.entries(t.vars)) root.style.setProperty(k, v);
    root.dataset["mode"] = t.mode;
    root.dataset["reduceMotion"] = String(t.reduceMotion);
    setIcon($("btn-theme"), t.mode === "dark" ? "sun" : "moon");
    $("btn-theme").title = platformKeys(t.mode === "dark" ? "Switch to light theme (Ctrl+Shift+L)" : "Switch to dark theme (Ctrl+Shift+L)", state?.platform ?? "");
    lastBadge = -1;
    if (state) renderBadge(state.unread);
};

// ------------------------------------------------------------------ state

const STATUS_COPY: Record<string, {title: string; text: string; icon: "offline" | "warning" | "error"}> = {
    offline: {title: "You're offline", text: "Calyx is an online interface to Proton Mail and needs an internet connection. Your mailbox is safe on Proton's servers.", icon: "offline"},
    error: {title: "Proton Mail didn't load", text: "Something went wrong while loading Proton Mail. Try again in a moment.", icon: "warning"},
    crashed: {title: "The mailbox page stopped", text: "The page that shows Proton Mail stopped unexpectedly. Reloading usually fixes it.", icon: "error"},
};

const applyState = (s: ShellState): void => {
    const prev = state;
    state = s;
    root.dataset["loading"] = String(s.status === "loading" && !s.settingsOpen);
    root.dataset["integrated"] = String(s.integratedTitleBar);
    if (root.dataset["platform"] !== s.platform) {
        root.dataset["platform"] = s.platform;
        localiseTitles(document, s.platform);
    }

    $("tb-view-label").textContent = s.settingsOpen ? "Settings" : s.view || (s.status === "loading" ? "Loading…" : "Proton Mail");
    const count = $("tb-count");
    count.hidden = s.settingsOpen || s.unread <= 0;
    count.textContent = s.unread > 999 ? "999+" : String(s.unread);
    count.title = `${s.unread} unread in this view`;

    $("chip-safe").hidden = !s.safeMode;
    $("chip-degraded").hidden = s.safeMode || !s.refinementsDegraded;
    $("chip-storage").hidden = !s.storageWarning;
    $("chip-storage").title = s.storageWarning ?? "";
    $("btn-settings").setAttribute("aria-pressed", String(s.settingsOpen));
    $("btn-sidebar").hidden = s.settingsOpen;
    $("btn-back").hidden = s.settingsOpen || !s.canGoBack;

    // Status screens (Proton view hidden by the main process meanwhile).
    const screen = $("screen-status");
    const copy = STATUS_COPY[s.status];
    if (copy && !s.settingsOpen) {
        setIcon($("status-art"), copy.icon);
        $("status-title").textContent = copy.title;
        $("status-text").textContent = copy.text;
        $("status-detail").textContent = s.statusDetail;
        screen.hidden = false;
    } else {
        screen.hidden = true;
    }

    // Settings panel.
    const panel = $("settings");
    if (s.settingsOpen && !prev?.settingsOpen) {
        panel.hidden = false;
        void settings.open(s.settingsSection ?? "appearance");
    } else if (s.settingsOpen && s.settingsSection && s.settingsSection !== prev?.settingsSection) {
        settings.showSection(s.settingsSection);
    } else if (s.settingsOpen && prev && prev.safeMode !== s.safeMode) {
        void settings.refresh();
    } else if (!s.settingsOpen) {
        panel.hidden = true;
    }

    if (s.unread !== prev?.unread) renderBadge(s.unread);
};

// ------------------------------------------------------------------ badge (rendered here, applied by main)

const renderBadge = (count: number): void => {
    if (count === lastBadge) return;
    lastBadge = count;
    if (count <= 0) {
        void invoke("badge:set", 0, null);
        return;
    }
    const size = 32;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const css = getComputedStyle(root);
    ctx.fillStyle = css.getPropertyValue("--c-accent").trim() || "#a64f2a";
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = css.getPropertyValue("--c-accent-text").trim() || "#ffffff";
    const label = count > 99 ? "99+" : String(count);
    ctx.font = `700 ${label.length > 2 ? 12 : label.length > 1 ? 16 : 19}px "Inter Calyx", "Segoe UI", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, size / 2, size / 2 + 1);
    void invoke("badge:set", count, canvas.toDataURL("image/png"));
};

// ------------------------------------------------------------------ toasts

const showToast = (t: ShellToast): void => {
    const host = $("toasts");
    const iconEl = h("span", {class: "t-icon"});
    setIcon(iconEl, t.kind === "success" ? "check" : t.kind === "warning" ? "warning" : t.kind === "error" ? "error" : "info");
    const close = h("button", {class: "icon-btn", "aria-label": "Dismiss"});
    setIcon(close, "close");
    const el = h(
        "div",
        {class: `toast ${t.kind}`},
        iconEl,
        h("div", {class: "t-msg"}, t.message),
        t.action && t.actionLabel ? h("button", {class: "btn", on: {click: () => void action(t.action!)}}, t.actionLabel) : null,
        close,
    );
    const remove = () => el.remove();
    close.addEventListener("click", remove);
    host.append(el);
    while (host.children.length > 3) host.firstElementChild?.remove();
    setTimeout(remove, t.kind === "error" || t.kind === "warning" ? 9000 : 5000);
};

// ------------------------------------------------------------------ wiring

const b = bridge();
b.on("shell:theme", (p) => {
    applyTheme(p as ShellTheme);
    if (state?.settingsOpen) void settings.refresh();
});
b.on("shell:state", (p) => applyState(p as ShellState));
b.on("shell:toast", (p) => showToast(p as ShellToast));

