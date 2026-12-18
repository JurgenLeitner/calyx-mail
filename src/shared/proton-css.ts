/**
 * Generates the presentation layer injected into the Proton web application.
 *
 * Layer 1 — tokens: maps Calyx theme roles onto Proton's documented theming
 * custom properties (the same mechanism Proton's own themes use). This layer
 * only sets CSS variables and is the most resilient to Proton updates.
 *
 * Layer 2 — refinements (resources/proton/refinements.css): spacing, shape and
 * typographic polish targeting a small set of stable Proton class names. It
 * is removed automatically if those anchors disappear (see main/presentation.ts).
 *
 * Nothing here alters message contents: message bodies are rendered by Proton
 * inside sandboxed iframes which this CSS never targets.
 */

import {mailboxExtras} from "./prefs.js";
import type {Prefs} from "./prefs.js";
import {resolveTokens, THEMES, type ThemeId, type ThemeMode} from "./themes.js";

export interface ResolvedTheme {
    id: ThemeId;
    mode: ThemeMode;
}

export const resolveActiveTheme = (prefs: Prefs, systemPrefersDark: boolean): ResolvedTheme => {
    const choice = prefs.appearance.theme;
    const id: ThemeId = choice === "system" ? (systemPrefersDark ? prefs.appearance.darkTheme : prefs.appearance.lightTheme) : choice;
    return {id, mode: THEMES[id].mode};
};

const mix = (a: string, pct: number, b: string): string => `color-mix(in oklab, ${a} ${pct}%, ${b})`;

const DENSITY = {
    compact: {navH: "1.875rem", itemColumn: "0.4375rem", itemRow: "0.25rem", gap: "0.375rem"},
    comfortable: {navH: "2.125rem", itemColumn: "0.75rem", itemRow: "0.4375rem", gap: "0.5rem"},
    spacious: {navH: "2.375rem", itemColumn: "1.0625rem", itemRow: "0.6875rem", gap: "0.75rem"},
} as const;

// "full" uses a very large finite value so calc() in refinements.css stays valid.
const READING_WIDTH = {full: "400rem", comfortable: "60rem", narrow: "46rem"} as const;

/** Returns a map of Calyx shell variables (`--c-*`) for the shell UI. */
export const shellVariables = (prefs: Prefs, theme: ResolvedTheme): Record<string, string> => {
    const t = resolveTokens(theme.id, prefs.appearance.accent);
    return {
        "--c-chrome": t.chrome,
        "--c-sidebar": t.sidebar,
        "--c-list": t.list,
        "--c-reader": t.reader,
        "--c-elevated": t.elevated,
        "--c-weak": t.weak,
        "--c-strong": t.strong,
        "--c-text": t.text,
        "--c-text-weak": t.textWeak,
        "--c-text-hint": t.textHint,
        "--c-text-disabled": t.textDisabled,
        "--c-border": t.border,
        "--c-border-weak": t.borderWeak,
        "--c-accent": t.accent,
        "--c-accent-text": t.accentText,
        "--c-danger": t.danger,
        "--c-warning": t.warning,
        "--c-success": t.success,
        "--c-info": t.info,
        "--c-shadow": t.shadow,
    };
};

/** Layer 1: Proton theming tokens. */
export const buildTokenCss = (prefs: Prefs, theme: ResolvedTheme): string => {
    const t = resolveTokens(theme.id, prefs.appearance.accent);
    const ap = prefs.appearance;
    const dark = theme.mode === "dark";
    const accent = "var(--calyx-accent)";

    // Selected list item.
    const selected = {
        tint: {bg: mix(t.accent, dark ? 22 : 13, t.reader), text: t.text, icon: mix(t.accent, dark ? 40 : 26, t.reader)},
        fill: {bg: t.accent, text: t.accentText, icon: mix(t.accent, 80, dark ? "#000" : "#000")},
        outline: {bg: t.reader, text: t.text, icon: t.strong},
    }[ap.selectionStyle];

    const unreadBg = ap.unreadStyle === "tint" ? mix(t.accent, dark ? 9 : 6, t.listUnread) : t.listUnread;
    const readText = ap.readStyle === "muted" ? t.textWeak : t.text;
    const density = DENSITY[ap.density];

    const vars: Record<string, string> = {
        // Calyx private variables used by the refinements layer.
        "--calyx-accent": t.accent,
        "--calyx-accent-text": t.accentText,
        "--calyx-chrome": t.chrome,
        "--calyx-reader": t.reader,
        "--calyx-list": t.list,
        "--calyx-border": t.border,
        "--calyx-border-weak": t.borderWeak,
        "--calyx-text-weak": t.textWeak,
        "--calyx-nav-h": density.navH,
        "--calyx-item-pad-column": density.itemColumn,
        "--calyx-item-pad-row": density.itemRow,
        "--calyx-gap": density.gap,
        "--calyx-reading-width": READING_WIDTH[prefs.layout.readingWidth],
        "--calyx-unread-marker": ap.unreadStyle === "accent" ? accent : "transparent",
        "--calyx-selected-ring": ap.selectionStyle === "outline" ? accent : "transparent",
        "--calyx-selected-bar": ap.selectionStyle === "tint" ? accent : "transparent",

        // Brand / interaction scale (Proton expects minor/major shades).
        "--primary": accent,
        "--primary-contrast": t.accentText,
        "--primary-minor-2": mix(accent, 10, t.reader),
        "--primary-minor-1": mix(accent, 20, t.reader),
        "--primary-major-1": mix(accent, 88, dark ? "#fff" : "#000"),
        "--primary-major-2": mix(accent, 76, dark ? "#fff" : "#000"),
        "--primary-major-3": mix(accent, 64, dark ? "#fff" : "#000"),
        "--interaction-norm": accent,
        "--interaction-norm-contrast": t.accentText,
        "--interaction-norm-minor-2": mix(accent, 10, t.reader),
        "--interaction-norm-minor-1": mix(accent, 20, t.reader),
        "--interaction-norm-major-1": mix(accent, 88, dark ? "#fff" : "#000"),
        "--interaction-norm-major-2": mix(accent, 76, dark ? "#fff" : "#000"),
        "--interaction-norm-major-3": mix(accent, 64, dark ? "#fff" : "#000"),
        "--interaction-norm-hover": "var(--interaction-norm-major-1)",
        "--interaction-norm-active": "var(--interaction-norm-major-2)",

        "--interaction-weak-minor-2": mix(t.weak, 50, t.reader),
        "--interaction-weak-minor-1": mix(t.weak, 75, t.reader),
        "--interaction-weak": t.weak,
        "--interaction-weak-major-1": t.strong,
        "--interaction-weak-major-2": mix(t.strong, 80, t.text),
        "--interaction-weak-major-3": mix(t.strong, 65, t.text),
        "--interaction-weak-contrast": t.text,
        "--interaction-default": "transparent",
        "--interaction-default-hover": mix(t.text, dark ? 7 : 5, "transparent"),
        "--interaction-default-active": mix(t.text, dark ? 12 : 9, "transparent"),

        // Text, borders, surfaces.
        "--text-norm": t.text,
        "--text-weak": t.textWeak,
        "--text-hint": t.textHint,
        "--text-disabled": t.textDisabled,
        "--text-invert": t.reader,
        "--border-norm": t.border,
        "--border-weak": t.borderWeak,
        "--background-norm": t.reader,
        "--background-weak": t.weak,
        "--background-strong": t.strong,
        "--background-invert": t.text,
        "--backdrop-norm": dark ? "rgb(0 0 0 / 0.55)" : `rgb(${t.shadow} / 0.32)`,

        "--field-norm": t.border,
        "--field-hover": t.textHint,
        "--field-disabled": t.borderWeak,
        "--focus-outline": accent,
        "--focus-ring": mix(accent, 28, "transparent"),

        "--signal-danger": t.danger,
        "--signal-danger-minor-2": mix(t.danger, 10, t.reader),
        "--signal-danger-minor-1": mix(t.danger, 20, t.reader),
        "--signal-danger-major-1": mix(t.danger, 88, dark ? "#fff" : "#000"),
        "--signal-danger-major-2": mix(t.danger, 76, dark ? "#fff" : "#000"),
        "--signal-danger-major-3": mix(t.danger, 64, dark ? "#fff" : "#000"),
        "--signal-danger-contrast": dark ? "#1a1a1a" : "#ffffff",
        "--signal-warning": t.warning,
        "--signal-warning-minor-2": mix(t.warning, 10, t.reader),
        "--signal-warning-minor-1": mix(t.warning, 20, t.reader),
        "--signal-warning-major-1": mix(t.warning, 88, dark ? "#fff" : "#000"),
        "--signal-warning-major-2": mix(t.warning, 76, dark ? "#fff" : "#000"),
        "--signal-warning-major-3": mix(t.warning, 64, dark ? "#fff" : "#000"),
        "--signal-warning-contrast": "#1a1a1a",
        "--signal-success": t.success,
        "--signal-success-minor-2": mix(t.success, 10, t.reader),
        "--signal-success-minor-1": mix(t.success, 20, t.reader),
        "--signal-success-major-1": mix(t.success, 88, dark ? "#fff" : "#000"),
        "--signal-success-major-2": mix(t.success, 76, dark ? "#fff" : "#000"),
        "--signal-success-major-3": mix(t.success, 64, dark ? "#fff" : "#000"),
        "--signal-success-contrast": dark ? "#1a1a1a" : "#ffffff",
        "--signal-info": t.info,
        "--signal-info-minor-2": mix(t.info, 10, t.reader),
        "--signal-info-minor-1": mix(t.info, 20, t.reader),
        "--signal-info-major-1": mix(t.info, 88, dark ? "#fff" : "#000"),
        "--signal-info-major-2": mix(t.info, 76, dark ? "#fff" : "#000"),
        "--signal-info-major-3": mix(t.info, 64, dark ? "#fff" : "#000"),
        "--signal-info-contrast": dark ? "#1a1a1a" : "#ffffff",

        "--shadow-norm-opacity": dark ? "0.35" : "0.07",
        "--shadow-raised-opacity": dark ? "0.4" : "0.09",
        "--shadow-lifted-opacity": dark ? "0.5" : "0.14",

        // Proton "optional" theming hooks (see @proton/styles custom-properties/_optionals.scss).
        "--optional-shadow-default-color": t.shadow,
        "--optional-background-lowered": t.list,
        "--optional-background-elevated": t.elevated,
        "--optional-header-background-color": t.chrome,
        "--optional-sidebar-background-color": t.sidebar,
        "--optional-sidebar-text-color": t.text,
        "--optional-toolbar-background-color": t.reader,
        "--optional-toolbar-border-bottom-color": t.borderWeak,
        "--optional-toolbar-text-color": t.text,
        "--optional-toolbar-separator-color": t.border,
        "--optional-navigation-current-item-marker-color": accent,
        "--optional-navigation-current-item-background-color": mix(t.accent, dark ? 18 : 11, t.sidebar),
        "--optional-navigation-current-item-text-color": t.text,
        "--optional-navigation-item-count-background-color": mix(t.accent, dark ? 26 : 15, t.sidebar),
        "--optional-navigation-item-count-text-color": dark ? t.text : mix(t.accent, 80, "#000"),
        "--optional-scrollbar-thumb-color": mix(t.text, dark ? 22 : 18, "transparent"),
        "--optional-tooltip-background-color": dark ? t.strong : t.text,
        "--optional-tooltip-text-color": dark ? t.text : t.reader,
        "--optional-link-norm": accent,
        "--optional-link-hover": "var(--interaction-norm-major-1)",
        "--optional-link-active": "var(--interaction-norm-major-2)",
        "--optional-selection-background-color": mix(t.accent, dark ? 45 : 28, t.reader),
        "--optional-selection-text-color": t.text,
        "--optional-email-list-background-color": t.list,
        "--optional-email-item-unread-background-color": unreadBg,
        "--optional-email-item-unread-text-color": t.text,
        "--optional-email-item-unread-icon-background-color": t.strong,
        "--optional-email-item-read-background-color": t.list,
        "--optional-email-item-read-text-color": readText,
        "--optional-email-item-read-icon-background-color": t.weak,
        "--optional-email-item-selected-background-color": selected.bg,
        "--optional-email-item-selected-text-color": selected.text,
        "--optional-email-item-selected-icon-background-color": selected.icon,
        "--optional-email-message-view-background-color": t.reader,
        "--optional-email-message-view-comfort-background-color": t.reader,
        "--optional-field-background-color": dark ? t.weak : t.elevated,
        "--optional-field-text-color": t.text,
        "--optional-field-placeholder-color": t.textHint,
        "--optional-field-hover-background-color": dark ? t.weak : t.elevated,
        "--optional-field-focus-background-color": dark ? t.weak : t.elevated,
        "--optional-field-disabled-background-color": t.weak,
        "--optional-field-disabled-text-color": t.textDisabled,
        "--optional-favorite-icon-color": t.star,
        "--optional-mark-background-color": t.markBg,
        "--optional-mark-text-color": t.markText,
        "--optional-modal-background-color": t.elevated,
        "--optional-modal-text-color": t.text,
        "--optional-file-preview-background-color": t.reader,
        "--optional-file-preview-text-color": t.text,
        "--optional-mini-calendar-today-color": accent,
        "--optional-logo-text-proton-color": t.text,
        "--optional-logo-text-product-color": accent,
        "--optional-highlight-background-norm": mix(t.accent, 14, t.reader),
        "--optional-drawerappsection-background-color": t.sidebar,
        "--optional-interaction-ngc-secondary": t.weak,
        "--optional-interaction-ngc-secondary-hover": t.strong,
        "--optional-interaction-ngc-secondary-active": mix(t.strong, 80, t.text),
        "--optional-interaction-ngc-control-strong": mix(t.accent, 35, t.reader),
        "--optional-interaction-ngc-control-stronger": mix(t.accent, 60, t.reader),
        // Neutralise Proton's promotional purple so it matches the theme.
        "--optional-promotion-text-color": t.text,
        "--optional-promotion-text-weak": t.textWeak,
        "--optional-promotion-interaction-hover": mix(t.accent, 8, "transparent"),
        "--optional-promotion-background-start": mix(t.accent, 12, "transparent"),
        "--optional-promotion-background-end": mix(t.accent, 4, "transparent"),
        "--optional-promotion-secondary-color": accent,
        "--optional-shadow-primary-color": t.shadow,
        // New-generation canvas layout (only active when Proton sets data-ngc).
        "--optional-canvas-background": t.chrome,
        "--optional-canvas-border": `1px solid ${t.borderWeak}`,
    };

    const body = Object.entries(vars)
        .map(([k, v]) => `  ${k}: ${v} !important;`)
        .join("\n");

    return [
        "/* Calyx presentation layer — tokens (generated). */",
        ":root, :root .ui-standard, :root .ui-prominent, :root[data-ngc], :root[data-ngc] .ui-standard {",
        body,
        "}",
        `:root { color-scheme: ${theme.mode} !important; accent-color: ${t.accent}; }`,
        `::selection { background: ${mix(t.accent, dark ? 45 : 28, t.reader)}; color: ${t.text}; }`,
        ap.reduceMotion
            ? "*, *::before, *::after { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; scroll-behavior: auto !important; }"
            : "",
    ].join("\n");
};

/**
 * Base fixes applied with the token layer (also when refinements are degraded):
 *  - Proton's sign-in pages paint a fixed light gradient; use the theme instead.
 *  - Optionally hide Proton's AI assistant (Lumo) entry points.
 */
export const buildBaseCss = (prefs: Prefs): string => {
    const parts: string[] = [
        "/* Calyx presentation layer — base (generated). */",
        // Proton's settings gear in the top bar opens a web-settings drawer that is easily
        // mistaken for Calyx's own settings; Calyx Settings links to Proton's settings in the browser.
        '.topnav-listItem:has([data-testid="settings-drawer-app-button:settings-icon"]) { display: none !important; }',
        // The gear was the last item and carried the right-hand spacing; without it the
        // account button sits against the window edge, so give the bar that spacing back.
        'ul:has(> .topnav-listItem [data-testid="settings-drawer-app-button:settings-icon"]) { padding-inline-end: 1rem !important; }',
        ".sign-layout-bg, .sign-layout-container { background-image: none !important; background-color: var(--calyx-chrome) !important; }",
        ".sign-layout { background-color: var(--optional-background-elevated, var(--background-norm)) !important; }",
    ];
    if (prefs.privacy.hideProtonAi) {
        parts.push(
            [
                ".lumo-troubleshoot-launcher",
                ".lumo-pet-cat-button",
                ".lumo-pet-menu",
                ".lumo-floating-panel-dock",
                ".lumo-floating-panel-card",
                '[data-testid="lumo-drawer-app-button:lumo-icon"]',
                '[data-testid^="mail-quick-settings:lumo"]',
            ].join(",\n") + " { display: none !important; }",
        );
    }
    return parts.join("\n");
};

/** The folder list in Proton's sidebar (the one holding the Folders / Labels headers). */
const NAV_LIST = 'aside.sidebar ul:has(> li [data-shortcut-target="toggle-folders"])';

/**
 * Layout module: collapsed sidebar (uses Proton's own collapsed-sidebar styles where
 * present) and the Windows/Linux mailbox additions (see mailboxExtras).
 */
export const buildLayoutCss = (prefs: Prefs, platform = ""): string => {
    const parts: string[] = ["/* Calyx presentation layer — layout (generated). */"];
    const x = mailboxExtras(prefs, platform);
    if (x.hideUpsell) {
        parts.push('.topnav-listItem:has([data-testid^="cta:"]), .topnav-listItem:has(.button-promotion) { display: none !important; }');
    }
    if (x.labelsFirst) {
        // Visual order only (CSS flex order): system folders up to Starred, then Labels,
        // then Folders, then the remaining system folders. Proton's own order is untouched.
        parts.push(
            [
                `${NAV_LIST} { display: flex !important; flex-direction: column !important; }`,
                `${NAV_LIST} > * { order: 0; }`,
                `${NAV_LIST} > :has([data-testid="navigation-link:starred"]) ~ * { order: 3; }`,
                `${NAV_LIST} > :has([data-shortcut-target="toggle-folders"]), ${NAV_LIST} > :has([data-shortcut-target="toggle-folders"]) ~ * { order: 2; }`,
                `${NAV_LIST} > :has([data-shortcut-target="toggle-labels"]), ${NAV_LIST} > :has([data-shortcut-target="toggle-labels"]) ~ * { order: 1; }`,
            ].join("\n"),
        );
    }
    if (x.listDates) {
        // The date text itself stays Proton's (hidden); Calyx shows its own label from
        // data-calyx-date, which the mailbox helper derives from Proton's full date.
        parts.push(
            [
                "time[data-calyx-date] { visibility: hidden !important; position: relative !important; white-space: nowrap !important; }",
                "time[data-calyx-date]::after { content: attr(data-calyx-date); visibility: visible; position: absolute; inset-inline-end: 0; inset-block-start: 0; white-space: nowrap; }",
            ].join("\n"),
        );
    }
    if (x.wideResize) {
        // Width chosen with Calyx's separator (set by the mailbox helper as a CSS variable).
        parts.push(
            '[data-testid="resizable-wrapper"][data-calyx-width] { width: var(--calyx-list-width) !important; min-width: 0 !important; max-width: none !important; }',
            // Let the list toolbar fit narrower lists instead of overflowing.
            '[data-testid="resizable-wrapper"][data-calyx-width] .enhanced-list-container > .sticky { overflow-x: auto; scrollbar-width: none; }',
            // While dragging: no text selection, and the message frame must not swallow the mouse.
            "body[data-calyx-resizing], body[data-calyx-resizing] * { user-select: none !important; cursor: col-resize !important; }",
            "body[data-calyx-resizing] iframe { pointer-events: none !important; }",
        );
    }
    if (prefs.layout.sidebarCollapsed) {
        // Hide the navigation column on desktop widths only; below Proton's "small"
        // breakpoint the sidebar is an off-canvas drawer opened by the hamburger
        // button and must stay functional. The main area is flex and expands.
        parts.push("@media (min-width: 43em) { aside.sidebar { display: none !important; } }");
    }
    return parts.join("\n");
};
