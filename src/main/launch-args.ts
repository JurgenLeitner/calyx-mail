/**
 * What another program asks Calyx to do through its command line: open an e-mail link
 * (`--mail-link -- "mailto:…"`) or start a message with files attached (Explorer's
 * "Send with Calyx", files dropped on the desktop icon).
 *
 * Any program can start Calyx this way, so the input is treated as hostile: a link can
 * only prefill recipients, subject and text, never attach a file, and nothing is ever
 * sent without the user pressing Send in Proton.
 */

import path from "node:path";
import {fileURLToPath} from "node:url";

export const MAIL_LINK_FLAG = "--mail-link";
/** Proton's own limit per message. */
export const MAX_FILES = 100;
const MAX_LINK = 30_000;

export interface LaunchRequest {
    mailto: string | null;
    files: string[];
}

const FIELDS = ["to", "cc", "bcc", "subject", "body"] as const;

const decode = (s: string): string => {
    try {
        return decodeURIComponent(s);
    } catch {
        return s;
    }
};

/** Rebuild a mailto link from the fields Proton understands; anything else (e.g. `attach=`) is dropped. */
export const cleanMailto = (raw: string): string | null => {
    if (raw.length > MAX_LINK || !/^mailto:/i.test(raw)) return null;
    const rest = raw.slice("mailto:".length).replace(/^\/\//, "").split("#")[0]!;
    const q = rest.indexOf("?");
    const fields = new Map<string, string[]>();
    const add = (key: string, value: string): void => {
        // Line breaks belong in the text only; elsewhere they could smuggle in header lines.
        const v = key === "body" ? value.replace(/[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f]/g, " ") : value.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
        if (v) fields.set(key, [...(fields.get(key) ?? []), v]);
    };
    add("to", decode(q < 0 ? rest : rest.slice(0, q)));
    if (q >= 0) {
        for (const pair of rest.slice(q + 1).split("&")) {
            const eq = pair.indexOf("=");
            const key = decode(eq < 0 ? pair : pair.slice(0, eq)).toLowerCase();
            if (eq > 0 && (FIELDS as readonly string[]).includes(key)) add(key, decode(pair.slice(eq + 1)));
        }
    }
    const enc = (s: string): string => encodeURIComponent(s).replace(/%40/g, "@").replace(/%2C/g, ",");
    const query = FIELDS.slice(1)
        .filter((k) => fields.has(k))
        .map((k) => `${k}=${k === "cc" || k === "bcc" ? enc(fields.get(k)!.join(",")) : encodeURIComponent(fields.get(k)!.join(k === "body" ? "\n" : " "))}`)
        .join("&");
    return `mailto:${enc((fields.get("to") ?? []).join(","))}${query ? `?${query}` : ""}`;
};

/** `args`: the command line without the program itself. `ignore`: paths that are not files to send (the app folder in development). */
export const parseLaunchArgs = (args: readonly string[], cwd: string, ignore: readonly string[] = []): LaunchRequest => {
    const none: LaunchRequest = {mailto: null, files: []};
    const flag = args.indexOf(MAIL_LINK_FLAG);
    // Started as the e-mail link handler: take the link and nothing else, whatever follows it.
    if (flag >= 0) {
        const link = args.slice(flag + 1).find((a) => /^mailto:/i.test(a));
        return {...none, mailto: link ? cleanMailto(link) : null};
    }
    const files: string[] = [];
    let positional = false;
    for (const a of args) {
        if (!positional && a === "--") {
            positional = true;
            continue;
        }
        if (!a || (!positional && a.startsWith("-"))) continue;
        if (/^mailto:/i.test(a)) return {...none, mailto: cleanMailto(a)};
        let file = a;
        if (/^file:/i.test(a)) {
            try {
                file = fileURLToPath(a);
            } catch {
                continue;
            }
        } else if (/^[a-z][a-z0-9+.-]+:/i.test(a)) continue; // another kind of link (a drive letter is a single character)
        if (file.includes("\u0000")) continue;
        const full = path.resolve(cwd, file);
        if (!ignore.includes(full) && !files.includes(full)) files.push(full);
    }
    return {...none, files};
};
