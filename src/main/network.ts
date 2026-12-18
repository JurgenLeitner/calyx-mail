/**
 * Network policy for the Proton session.
 *
 *  - Proton first-party hosts: allowed (except diagnostic telemetry, if blocked).
 *  - Remote images in e-mails: allowed only as `image` requests, so Proton's own
 *    remote-content protection (ask / proxy / block) stays authoritative.
 *  - Any other third-party script, style, font, frame, XHR, websocket: blocked
 *    when `privacy.blockThirdPartyRequests` is on.
 *  - No request headers or bodies are inspected, recorded or modified, apart
 *    from removing the Electron/app token from the User-Agent.
 *
 * Only aggregate counters by host are kept in memory for the diagnostics view.
 */

import type {Session} from "electron";

import {isProtonHost, PROTON_AI_HOSTS, PROTON_TELEMETRY_HOSTS, PROTON_TELEMETRY_PATTERNS} from "./constants.js";
import type {NetworkDiagnostics} from "../shared/ipc.js";

interface Policy {
    blockTelemetry: () => boolean;
    blockThirdParty: () => boolean;
    /** Narrow, explicit exceptions (e.g. Linux spell-check dictionaries when the user opts in). */
    allowHost: (host: string) => boolean;
    /** Block Proton's AI assistant host. */
    blockProtonAi: () => boolean;
}

const stats = {
    since: Date.now(),
    blockedTelemetry: 0,
    blockedAi: 0,
    blockedThirdParty: new Map<string, number>(),
    remoteImageHosts: new Set<string>(),
};

const PASSTHROUGH_SCHEMES = new Set(["data:", "blob:", "devtools:", "chrome-extension:"]);
const THIRD_PARTY_ALLOWED_TYPES = new Set(["image", "mainFrame"]);

export const decideRequest = (
    rawUrl: string,
    resourceType: string,
    policy: {blockTelemetry: boolean; blockThirdParty: boolean},
): {cancel: boolean; reason?: "telemetry" | "third-party" | "insecure"} => {
    let url: URL;
    try {
        url = new URL(rawUrl);
    } catch {
        return {cancel: true, reason: "insecure"};
    }
    if (PASSTHROUGH_SCHEMES.has(url.protocol)) return {cancel: false};

    const host = url.hostname.toLowerCase();
    const proton = isProtonHost(host);

    if (proton) {
        if (url.protocol !== "https:" && url.protocol !== "wss:") return {cancel: true, reason: "insecure"};
        if (policy.blockTelemetry) {
            if (PROTON_TELEMETRY_HOSTS.has(host)) return {cancel: true, reason: "telemetry"};
            if (PROTON_TELEMETRY_PATTERNS.some((re) => re.test(url.pathname))) return {cancel: true, reason: "telemetry"};
        }
        return {cancel: false};
    }

    // Third-party host.
    if (url.protocol === "http:" && resourceType !== "image") return {cancel: true, reason: "insecure"};
    if (policy.blockThirdParty && !THIRD_PARTY_ALLOWED_TYPES.has(resourceType)) {
        return {cancel: true, reason: "third-party"};
    }
    return {cancel: false};
};

export const installNetworkPolicy = (session: Session, policy: Policy): void => {
    // Attachments are fetched (encrypted) only on request; never keep them in the HTTP disk cache.
    session.webRequest.onHeadersReceived({urls: ["https://mail.proton.me/api/mail/*/attachments/*"]}, (details, callback) => {
        const headers = {...(details.responseHeaders ?? {})};
        for (const k of Object.keys(headers)) if (k.toLowerCase() === "cache-control") delete headers[k];
        headers["Cache-Control"] = ["no-store"];
        callback({responseHeaders: headers});
    });
    session.webRequest.onBeforeRequest({urls: ["<all_urls>"]}, (details, callback) => {
        let host = "";
        try {
            host = new URL(details.url).hostname;
        } catch {
            /* handled by decideRequest */
        }
        if (host && policy.allowHost(host)) return callback({cancel: false});
        if (host && policy.blockProtonAi() && PROTON_AI_HOSTS.has(host)) {
            stats.blockedAi++;
            return callback({cancel: true});
        }
        const decision = decideRequest(details.url, details.resourceType, {
            blockTelemetry: policy.blockTelemetry(),
            blockThirdParty: policy.blockThirdParty(),
        });
        if (decision.cancel) {
            if (decision.reason === "telemetry") stats.blockedTelemetry++;
            else {
                try {
                    const host = new URL(details.url).hostname;
                    stats.blockedThirdParty.set(host, (stats.blockedThirdParty.get(host) ?? 0) + 1);
                } catch {
                    /* ignore */
                }
            }
        } else if (details.resourceType === "image") {
            try {
                const host = new URL(details.url).hostname;
                if (!isProtonHost(host)) stats.remoteImageHosts.add(host);
            } catch {
                /* ignore */
            }
        }
        callback({cancel: decision.cancel});
    });
};

/** Chrome-like UA without the "Electron/x" and "Calyx/x" tokens (avoids a unique fingerprint). */
export const purifyUserAgent = (ua: string): string =>
    ua
        .replace(/\s?Electron\/[\d.]+/i, "")
        .replace(/\s?calyx(-mail)?\/[\d.]+/i, "")
        .replace(/\s{2,}/g, " ")
        .trim();

export const networkDiagnostics = (): NetworkDiagnostics => ({
    since: stats.since,
    blockedTelemetry: stats.blockedTelemetry,
    blockedAi: stats.blockedAi,
    blockedThirdParty: [...stats.blockedThirdParty.entries()]
        .map(([host, count]) => ({host, count}))
        .sort((a, b) => b.count - a.count)
        .slice(0, 50),
    allowedRemoteImageHosts: stats.remoteImageHosts.size,
});

/** The shell session (calyx://) must never touch the network. */
export const lockDownShellSession = (session: Session): void => {
    session.webRequest.onBeforeRequest({urls: ["<all_urls>"]}, (details, callback) => {
        const ok = details.url.startsWith("calyx://") || details.url.startsWith("devtools://") || details.url.startsWith("data:");
        callback({cancel: !ok});
    });
};
