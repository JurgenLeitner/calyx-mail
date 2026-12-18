import path from "node:path";

export const APP_NAME = "Calyx";
/** Windows AppUserModelID / Linux desktop identity. Must match electron-builder `appId`. */
export const APP_ID = "app.calyx.mail";

/** Persistent partition for the Proton session (cookies, local storage). */
export const PROTON_PARTITION = "persist:proton";

/** In-memory (non-persistent) partition for attachment viewer windows. */
export const PREVIEW_PARTITION = "calyx-preview";

export const PROTON_ENTRY_URL = "https://mail.proton.me/";

/** Hosts the Proton view may navigate to in-app. Everything else opens in the default browser. */
export const IN_APP_HOSTS = new Set(["mail.proton.me", "account.proton.me", "verify.proton.me"]);

/** Proton first-party domains. Requests to these are never blocked (except telemetry paths). */
export const PROTON_DOMAINS = ["proton.me", "protonmail.com", "protonmail.ch", "pm.me"];

/**
 * Proton diagnostic endpoints blocked when `privacy.blockProtonTelemetry` is on.
 * These carry usage statistics or crash reports; blocking them does not affect mail.
 * User-initiated bug reports (/core/v4/reports/bug) are deliberately NOT blocked.
 */
export const PROTON_TELEMETRY_PATTERNS: ReadonlyArray<RegExp> = [
    /^\/api\/data\/v1\/stats(\/|$)/,
    /^\/api\/data\/v1\/metrics(\/|$)/,
    /^\/api\/core\/v4\/reports\/sentry(\/|$)/,
    /^\/api\/core\/v4\/reports\/csp(\/|$)/,
];
/** Proton's AI assistant (Lumo). Blocked when `privacy.hideProtonAi` is on. */
export const PROTON_AI_HOSTS = new Set(["lumo.proton.me", "lumo-api.proton.me"]);

export const PROTON_TELEMETRY_HOSTS = new Set(["reports.proton.me", "sentry.proton.me"]);

export const UI_SCHEME = "calyx";
export const UI_HOST = "app";
export const UI_ORIGIN = `${UI_SCHEME}://${UI_HOST}`;
export const UI_ENTRY = `${UI_ORIGIN}/renderer/index.html`;

export const TITLE_BAR_HEIGHT = 40;

/** Proton's own settings (account app), opened in the user's browser from Calyx Settings. */
export const PROTON_SETTINGS_URL = "https://account.proton.me/mail";

/** Fallback when the in-app update check cannot complete (see updater.ts). */
export const RELEASES_URL = "https://github.com/JurgenLeitner/calyx-mail/releases/latest";

/** dist/ui (served via calyx://app). __dirname is dist/main at runtime. */
export const UI_ROOT = path.join(__dirname, "..", "ui");
export const RESOURCES_ROOT = path.join(__dirname, "..", "..", "resources");

export const isProtonHost = (host: string): boolean =>
    PROTON_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
