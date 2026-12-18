/**
 * Calyx icon set — 24px grid, 1.75 stroke, round caps/joins.
 * Hand-authored; no external icon library is loaded.
 */

const svg = (body: string, extra = ""): string =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${body}</svg>`;

export const ICONS = {
    /** Brand mark: three sepals cradling an envelope fold. */
    brand: `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.6c1.9 2 2.9 4.2 2.9 6.6 0 1.1-.2 2.1-.6 3.1L12 14.5l-2.3-2.2a8 8 0 0 1-.6-3.1c0-2.4 1-4.6 2.9-6.6Z" opacity=".95"/><path fill="currentColor" d="M3.2 8.4c2.7-.2 5 .5 6.8 2l2 1.9-2.3 3.4C6.3 15.6 4 13.3 3.2 8.4Z" opacity=".72"/><path fill="currentColor" d="M20.8 8.4c-.8 4.9-3.1 7.2-6.5 7.3L12 12.3l2-1.9c1.8-1.5 4.1-2.2 6.8-2Z" opacity=".72"/><path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" d="M5 15.2v3.3c0 .8.7 1.5 1.5 1.5h11c.8 0 1.5-.7 1.5-1.5v-3.3M5.6 16.6 12 20l6.4-3.4"/></svg>`,
    sidebar: svg(`<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M9.5 4.5v15"/><path d="M6 8h1.5M6 11h1.5"/>`),
    reload: svg(`<path d="M20 11.5A8 8 0 1 1 17.7 6"/><path d="M20 4.5V9h-4.5"/>`),
    back: svg(`<path d="M15 18l-6-6 6-6"/>`),
    sun: svg(`<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>`),
    moon: svg(`<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/>`),
    settings: svg(
        `<path d="M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z"/><path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.6-2-3.4-2.4.9a7.6 7.6 0 0 0-2.6-1.5L14 2.4h-4l-.4 2.5A7.6 7.6 0 0 0 7 6.4l-2.4-.9-2 3.4 2 1.6a7.6 7.6 0 0 0 0 3l-2 1.6 2 3.4 2.4-.9a7.6 7.6 0 0 0 2.6 1.5l.4 2.5h4l.4-2.5a7.6 7.6 0 0 0 2.6-1.5l2.4.9 2-3.4-2-1.6Z"/>`,
    ),
    palette: svg(`<path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.8-.9 1.8-1.8 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-1 .8-1.8 1.8-1.8h2.1A4.3 4.3 0 0 0 21 10.7C21 6.4 17 3 12 3Z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7.2" r="1"/><circle cx="14.5" cy="7.2" r="1"/>`),
    layout: svg(`<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M9 4.5v15M14.5 4.5v15"/>`),
    bell: svg(`<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>`),
    window: svg(`<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M3.5 8.5h17"/><path d="M6.5 6.5h.01M9 6.5h.01"/>`),
    download: svg(`<path d="M12 4v11"/><path d="m7.5 10.5 4.5 4.5 4.5-4.5"/><path d="M5 19.5h14"/>`),
    database: svg(`<ellipse cx="12" cy="6" rx="7.5" ry="2.8"/><path d="M4.5 6v6c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8V6"/><path d="M4.5 12v6c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8v-6"/>`),
    shield: svg(`<path d="M12 3 5 6v5.5c0 4.4 3 8 7 9.5 4-1.5 7-5.1 7-9.5V6l-7-3Z"/><path d="m9 12 2.2 2.2L15.5 10"/>`),
    info: svg(`<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6h.01"/>`),
    close: svg(`<path d="M6 6l12 12M18 6 6 18"/>`),
    check: svg(`<circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.4 2.4 4.6-4.8"/>`),
    warning: svg(`<path d="M10.3 4.2 2.8 17.5A2 2 0 0 0 4.5 20.5h15a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z"/><path d="M12 9.5v4M12 17h.01"/>`),
    error: svg(`<circle cx="12" cy="12" r="9"/><path d="M15 9l-6 6M9 9l6 6"/>`),
    offline: svg(`<path d="M2.5 8.8A15 15 0 0 1 7 6.1M21.5 8.8A15 15 0 0 0 11 5.1"/><path d="M5.5 12.3a10 10 0 0 1 4-2.2M18.5 12.3a10 10 0 0 0-2.3-1.6"/><path d="M8.8 15.6a5 5 0 0 1 6.4 0"/><path d="M12 19.5h.01"/><path d="M3 3l18 18"/>`),
    folder: svg(`<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-10Z"/>`),
    broom: svg(`<path d="M14 4l6 6"/><path d="M17 7l-6.5 6.5"/><path d="M10.5 13.5 4 20h6.5l3-3"/><path d="M8 15.8l2.2 2.2"/>`),
    zoomIn: svg(`<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.4-4.4M11 8.5v5M8.5 11h5"/>`),
    zoomOut: svg(`<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.4-4.4M8.5 11h5"/>`),
    fit: svg(`<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M7 12h10M9.5 9.5 7 12l2.5 2.5M14.5 9.5 17 12l-2.5 2.5"/>`),
    chevronLeft: svg(`<path d="M14.5 6.5 9 12l5.5 5.5"/>`),
    chevronRight: svg(`<path d="M9.5 6.5 15 12l-5.5 5.5"/>`),
    chevronUp: svg(`<path d="M6.5 14.5 12 9l5.5 5.5"/>`),
    chevronDown: svg(`<path d="M6.5 9.5 12 15l5.5-5.5"/>`),
    markup: svg(`<path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17v3Z"/><path d="M14 8l3 3"/><path d="M13 20h7"/>`),
    search: svg(`<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.4-4.4"/>`),
    fullscreen: svg(`<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>`),
    external: svg(`<path d="M14 4h6v6"/><path d="M20 4l-8.5 8.5"/><path d="M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10"/>`),
    file: svg(`<path d="M13.5 3.5H7A1.5 1.5 0 0 0 5.5 5v14A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V8.5l-5-5Z"/><path d="M13.5 3.5v5h5"/>`),
    files: svg(`<path d="M15 3.5H9.5A1.5 1.5 0 0 0 8 5v11a1.5 1.5 0 0 0 1.5 1.5h8A1.5 1.5 0 0 0 19 16V7.5l-4-4Z"/><path d="M15 3.5v4h4"/><path d="M8 7H6.5A1.5 1.5 0 0 0 5 8.5v11A1.5 1.5 0 0 0 6.5 21H14a1.5 1.5 0 0 0 1.5-1.5V18"/>`),
    paperclip: svg(`<path d="m20 11.5-7.8 7.8a5 5 0 0 1-7.1-7.1l8.2-8.2a3.3 3.3 0 0 1 4.7 4.7l-8.2 8.2a1.7 1.7 0 0 1-2.4-2.4l7.5-7.5"/>`),
    keyboard: svg(`<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M9 10h.01M12 10h.01M15 10h.01M18 10h.01M7 14h10"/>`),
} as const;

export type IconName = keyof typeof ICONS;

/** Insert one of our constant SVG strings into an element. Never used with external data. */
export const setIcon = (el: Element, name: IconName): void => {
    el.innerHTML = ICONS[name];
};
