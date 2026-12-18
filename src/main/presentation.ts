/**
 * Injects (and removes) the Calyx presentation layer into Proton web contents.
 *
 * Only CSS is injected — Calyx never runs its own scripts in Proton's page.
 * The one exception is a read-only layout probe in an isolated world that
 * checks whether a few class names still exist (it reads no content), so that
 * layout refinements can be switched off automatically after a Proton update.
 */

import fs from "node:fs";
import path from "node:path";
import type {WebContents} from "electron";

import {buildBaseCss, buildLayoutCss, buildTokenCss, type ResolvedTheme} from "../shared/proton-css.js";
import type {Prefs} from "../shared/prefs.js";
import {RESOURCES_ROOT} from "./constants.js";
import {createLogger} from "./logger.js";

const log = createLogger("presentation");

let refinementsCss: string | null = null;
const loadRefinements = (): string => {
    if (refinementsCss === null) {
        try {
            refinementsCss = fs.readFileSync(path.join(RESOURCES_ROOT, "proton", "refinements.css"), "utf8");
        } catch (e) {
            log.error("refinements.css missing", e);
            refinementsCss = "";
        }
    }
    return refinementsCss;
};

interface Injected {
    keys: string[];
}

const PROBE_CODE = `(() => ({
  app: !!document.querySelector('.main, .content-container, .sign-layout-container, .loader-page'),
  mailbox: location.hostname === 'mail.proton.me' && !!document.querySelector('.content-container'),
  sidebar: !!document.querySelector('aside.sidebar'),
  header: !!document.querySelector('.header, header'),
  nav: !!document.querySelector('.navigation-link'),
  list: !!document.querySelector('.item-container, .items-column-list, .items-column-list-container, [data-shortcut-target="item-container"]')
}))()`;

export interface PresentationState {
    safeMode: boolean;
    degraded: boolean;
}

export class Presentation {
    private injected = new WeakMap<WebContents, Injected>();
    private probeTimers = new WeakMap<WebContents, NodeJS.Timeout>();
    private degraded = false;

    constructor(
        private readonly getPrefs: () => Prefs,
        private readonly getTheme: () => ResolvedTheme,
        private readonly isSafeMode: () => boolean,
        private readonly onDegradedChange: (degraded: boolean) => void,
    ) {}

    get isDegraded(): boolean {
        return this.degraded;
    }

    /** Attach to a Proton web contents: (re)inject on every new document. */
    attach(wc: WebContents): void {
        wc.on("dom-ready", () => {
            void this.apply(wc);
            this.scheduleProbe(wc);
        });
        wc.on("did-navigate-in-page", (_e, _url, isMainFrame) => {
            if (isMainFrame) this.scheduleProbe(wc);
        });
    }

    private async remove(wc: WebContents): Promise<void> {
        const prev = this.injected.get(wc);
        if (!prev) return;
        this.injected.delete(wc);
        for (const key of prev.keys) {
            await wc.removeInsertedCSS(key).catch(() => undefined);
        }
    }

    /** Re-apply the presentation layer (after preference or theme changes). */
    async apply(wc: WebContents): Promise<void> {
        if (wc.isDestroyed()) return;
        await this.remove(wc);
        if (this.isSafeMode()) return;
        const prefs = this.getPrefs();
        const theme = this.getTheme();
        const sheets = [buildTokenCss(prefs, theme), buildBaseCss(prefs), buildLayoutCss(prefs, process.platform)];
        if (prefs.appearance.refinements && !this.degraded) sheets.push(loadRefinements());
        const keys: string[] = [];
        for (const css of sheets) {
            if (!css.trim()) continue;
            try {
                keys.push(await wc.insertCSS(css, {cssOrigin: "author"}));
            } catch (e) {
                log.warn("insertCSS failed", e);
            }
        }
        this.injected.set(wc, {keys});
        try {
            wc.setZoomFactor(prefs.appearance.uiScale);
        } catch {
            /* ignore */
        }
    }

    private scheduleProbe(wc: WebContents): void {
        const existing = this.probeTimers.get(wc);
        if (existing) clearTimeout(existing);
        // Give Proton's single-page app time to render the mailbox.
        this.probeTimers.set(
            wc,
            setTimeout(() => void this.probe(wc), 12_000),
        );
    }

    /**
     * If the mailbox UI is up but the anchors our refinements rely on are gone,
     * Proton has changed its layout: fall back to tokens-only styling.
     */
    private async probe(wc: WebContents): Promise<void> {
        if (wc.isDestroyed() || this.isSafeMode() || !this.getPrefs().appearance.refinements) return;
        let result: Record<string, boolean>;
        try {
            result = await wc.executeJavaScriptInIsolatedWorld(1002, [{code: PROBE_CODE}], false);
        } catch {
            return;
        }
        if (!result?.["mailbox"]) return; // not in the mailbox (login page, loading)
        const healthy = !!(result["sidebar"] && result["nav"] && result["header"]);
        const degraded = !healthy;
        if (degraded !== this.degraded) {
            this.degraded = degraded;
            log.warn(degraded ? "layout anchors missing; refinements disabled" : "layout anchors restored");
            this.onDegradedChange(degraded);
            await this.apply(wc);
        }
    }

    resetDegraded(): void {
        this.degraded = false;
    }
}
