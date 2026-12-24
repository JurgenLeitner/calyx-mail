/**
 * Windows entries for the current user (HKCU only, no administrator rights):
 *  - "Send with Calyx" in Explorer's right-click menu for files;
 *  - Calyx as an e-mail app that can be chosen in Settings > Default apps (mailto links).
 * Windows never lets an app make itself the default; the user picks it there.
 *
 * Written at start (so they follow the program after an update or move) and when the
 * setting changes. The uninstaller removes the same keys (build/installer.nsh).
 */

import {execFile} from "node:child_process";
import path from "node:path";
import {promisify} from "node:util";
import {app, shell} from "electron";

import type {Prefs} from "../shared/prefs.js";
import {APP_NAME} from "./constants.js";
import {MAIL_LINK_FLAG} from "./launch-args.js";
import {createLogger} from "./logger.js";

const log = createLogger("windows-entries");
const run = promisify(execFile);

/** Tests write below a throw-away key instead of HKCU\Software. */
const testRoot = (): string | null => {
    const t = !app.isPackaged ? process.env["CALYX_TEST_REG_ROOT"] : undefined;
    return t && /^HKCU\\Software\\CalyxTest-[\w-]+$/.test(t) ? t : null;
};

/** The installed Windows app only: a portable copy can move, and would leave dead entries behind. */
export const windowsEntriesSupported = (): boolean => process.platform === "win32" && (testRoot() !== null || (app.isPackaged && !process.env["PORTABLE_EXECUTABLE_DIR"]));

interface Value {
    key: string;
    /** "" = the key's default value. */
    name: string;
    data: string;
}
interface Entry {
    remove: Array<{key: string; name?: string}>;
    values: Value[];
}

/** Exported for tests. `relRoot` is the path Windows resolves RegisteredApplications against. */
export const entryPlan = (root: string, exe: string): {sendMenu: Entry; mailLinks: Entry} => {
    const menu = `${root}\\Classes\\*\\shell\\Calyx.Send`;
    const cls = `${root}\\Classes\\Calyx.Url.mailto`;
    const vendor = `${root}\\Calyx`;
    const caps = `${vendor}\\Capabilities`;
    return {
        sendMenu: {
            remove: [{key: menu}],
            values: [
                {key: menu, name: "", data: `Send with ${APP_NAME}`},
                {key: menu, name: "Icon", data: `"${exe}",0`},
                // Explorer starts the program once per file with this model, up to 15; SendService gathers them.
                {key: menu, name: "MultiSelectModel", data: "Document"},
                {key: `${menu}\\command`, name: "", data: `"${exe}" -- "%1"`},
            ],
        },
        mailLinks: {
            remove: [{key: `${root}\\RegisteredApplications`, name: APP_NAME}, {key: vendor}, {key: cls}],
            values: [
                {key: cls, name: "", data: "URL:Email link"},
                {key: cls, name: "URL Protocol", data: ""},
                {key: `${cls}\\DefaultIcon`, name: "", data: `"${exe}",0`},
                {key: `${cls}\\shell\\open\\command`, name: "", data: `"${exe}" ${MAIL_LINK_FLAG} -- "%1"`},
                {key: caps, name: "ApplicationName", data: APP_NAME},
                {key: caps, name: "ApplicationDescription", data: "Desktop interface for Proton Mail"},
                {key: caps, name: "ApplicationIcon", data: `"${exe}",0`},
                {key: `${caps}\\URLAssociations`, name: "mailto", data: "Calyx.Url.mailto"},
                {key: `${root}\\RegisteredApplications`, name: APP_NAME, data: `${caps.replace(/^HKCU\\/, "")}`},
            ],
        },
    };
};

const reg = async (...args: string[]): Promise<boolean> => {
    try {
        await run(path.join(process.env["SystemRoot"] || "C:\\Windows", "System32", "reg.exe"), args, {windowsHide: true, timeout: 10_000});
        return true;
    } catch {
        return false;
    }
};

const apply = async (entry: Entry, on: boolean): Promise<boolean> => {
    if (!on) {
        for (const r of entry.remove) await reg("delete", r.key, ...(r.name ? ["/v", r.name] : []), "/f");
        return true;
    }
    const done = await Promise.all(entry.values.map((v) => reg("add", v.key, ...(v.name ? ["/v", v.name] : ["/ve"]), "/t", "REG_SZ", "/d", v.data, "/f")));
    return done.every(Boolean);
};

let chain: Promise<void> = Promise.resolve();

/** Make the registry match the settings. */
export const syncWindowsEntries = (prefs: Prefs["windows"]): Promise<void> => {
    if (!windowsEntriesSupported()) return Promise.resolve();
    chain = chain.then(async () => {
        const plan = entryPlan(testRoot() ?? "HKCU\\Software", process.execPath);
        const ok = [await apply(plan.sendMenu, prefs.sendMenu), await apply(plan.mailLinks, prefs.mailLinks)];
        if (!ok.every(Boolean)) log.warn("Windows entries could not be written");
    });
    return chain;
};

/** Windows' own page where the user chooses Calyx for e-mail links. */
export const openDefaultApps = (): void => {
    if (process.platform === "win32") void shell.openExternal(`ms-settings:defaultapps?registeredAppUser=${APP_NAME}`).catch((e) => log.warn("could not open Windows settings", e));
};
