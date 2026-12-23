/**
 * macOS: a note shown before Calyx first touches the login Keychain.
 *
 * The key that encrypts the sign-in cookies is kept there as "Calyx Safe Storage".
 * Calyx is signed ad hoc, so to macOS every version is a different program and it may
 * ask again after an update. While that question is open the app cannot respond, and if
 * the window is hidden behind others Calyx looks frozen. A native dialog is used because
 * it needs no web session, and creating one can already trigger the question.
 *
 * The version is recorded only once Proton's page has loaded, so a start that got
 * stuck shows the note again. Calyx never sees the password.
 */

import fs from "node:fs";
import path from "node:path";
import {app, dialog} from "electron";

import {APP_NAME} from "./constants.js";

export const KEYCHAIN_NOTE_FILE = "keychain-note.json";

/** Only installed Mac copies, on the first start of each version. Exported for tests. */
export const keychainNoteNeeded = (env: {platform: NodeJS.Platform; packaged: boolean; version: string; dataDir: string}): boolean => {
    if (env.platform !== "darwin" || !env.packaged) return false;
    try {
        const seen: unknown = JSON.parse(fs.readFileSync(path.join(env.dataDir, KEYCHAIN_NOTE_FILE), "utf8"));
        return (seen as {version?: unknown} | null)?.version !== env.version;
    } catch {
        return true;
    }
};

export const rememberKeychainNote = (dataDir: string, version: string): void => {
    try {
        fs.writeFileSync(path.join(dataDir, KEYCHAIN_NOTE_FILE), JSON.stringify({version}), "utf8");
    } catch {
        /* the note is simply shown again next time */
    }
};

export const keychainNoteText = {
    message: "macOS may ask for your Mac password",
    detail: [
        `${APP_NAME} keeps the key to your saved sign-in in your Mac's Keychain. After you click Continue, macOS may show a window that mentions "${APP_NAME} Safe Storage".`,
        "Which password: the one you use to log in to this Mac. Not your Proton password.",
        "Then click Always Allow, so macOS does not ask at every start.",
        `Where to look: the window can be hidden behind others. If ${APP_NAME} seems stuck, move your other windows aside.`,
        `${APP_NAME} never sees this password. If no window appears, there is nothing to do.`,
    ].join("\n\n"),
};

export const showKeychainNote = async (): Promise<void> => {
    app.focus({steal: true});
    await dialog.showMessageBox({type: "info", title: APP_NAME, ...keychainNoteText, buttons: ["Continue"], defaultId: 0});
};
