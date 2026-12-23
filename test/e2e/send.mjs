// End-to-end tests of messages started from outside Proton's page: e-mail links, files
// given to Calyx by Windows, and files dropped on the mailbox.
//
// The Proton view loads a static page on mail.proton.me (robots.txt, no sign-in, no
// mailbox). The test adds a stand-in for the parts of Proton's page the feature relies on
// (the New message button, the open-composer-with-mailto event, composers whose file field
// is enabled a moment later). Files are synthetic; nothing is uploaded or sent. Windows
// entries are written below a throw-away registry key, which is removed at the end.
import assert from "node:assert/strict";
import {execFileSync, spawn} from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {_electron as electron} from "playwright-core";

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, "..", "..");
const profile = path.join(root, "test", ".profiles", `send-${Date.now()}`);
const out = path.join(root, "test", ".artifacts");
const regRoot = `HKCU\\Software\\CalyxTest-${process.pid}`;
const files = path.join(profile, "_files");
fs.mkdirSync(out, {recursive: true});
fs.mkdirSync(path.join(files, "A folder"), {recursive: true});
const make = (name, text) => {
    const p = path.join(files, name);
    fs.writeFileSync(p, text);
    return p;
};
const contract = make("Contract – final (2) & co.docx", "SYNTHETIC-CONTRACT");
const notes = make("notes.txt", "SYNTHETIC-NOTES");
const third = make("third.pdf", "SYNTHETIC-THIRD");

const results = [];
const check = async (name, fn) => {
    try {
        await fn();
        results.push({name, ok: true});
        console.log(`  ok   ${name}`);
    } catch (e) {
        results.push({name, ok: false, error: String(e?.message ?? e)});
        console.log(`  FAIL ${name}\n       ${String(e?.message ?? e).split("\n").slice(0, 6).join("\n       ")}`);
    }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 15000, what = "condition") => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
        try {
            const v = await fn();
            if (v) return v;
        } catch {
            /* retry */
        }
        await sleep(100);
    }
    throw new Error(`timed out waiting for ${what}`);
};

const env = {...process.env, CALYX_TEST_PROFILE: profile, CALYX_TEST_NO_EXTERNAL: "1", CALYX_TEST_REG_ROOT: regRoot};
const app = await electron.launch({args: [".", contract], cwd: root, env, timeout: 60_000});
/** What Windows does when Calyx is already running: start it again with new arguments. */
const again = (...args) =>
    new Promise((resolve) => {
        const p = spawn(require("electron"), [root, ...args], {cwd: files, env, stdio: "ignore"});
        p.on("exit", resolve);
    });

try {
    const shell = await until(() => app.windows().find((p) => p.url().startsWith("calyx://app/")), 30000, "shell");
    await shell.waitForLoadState("domcontentloaded");
    const proton = await until(() => app.windows().find((p) => /proton\.me/.test(p.url())), 30000, "Proton view");

    const mailbox = async ({event = true, max = 3} = {}) => {
        await proton.goto("https://mail.proton.me/robots.txt");
        await proton.waitForLoadState("load");
        await proton.evaluate(
            ({event, max}) => {
                document.body.replaceChildren();
                document.body.style.cssText = "margin:0;height:100vh;font:14px sans-serif";
                window.__opened = [];
                window.__clicks = 0;
                const compose = (detail, how) => {
                    if (document.querySelectorAll("section.composer").length >= max) return;
                    const rec = {how, mailto: detail?.mailto ?? null, files: []};
                    window.__opened.push(rec);
                    const s = document.createElement("section");
                    s.className = "composer";
                    s.style.cssText = `position:fixed;bottom:0;right:${(window.__opened.length - 1) * 260}px;width:250px;height:220px;border:1px solid #888;background:#fff`;
                    const input = document.createElement("input");
                    Object.assign(input, {type: "file", multiple: true, disabled: true});
                    input.dataset.testid = "composer-attachments-button";
                    input.addEventListener("change", async () => {
                        // As Proton: take the files, then empty the field.
                        const list = [...input.files];
                        input.value = "";
                        for (const f of list) rec.files.push([f.name, await f.text()]);
                    });
                    s.append("Composer ", input);
                    document.body.append(s);
                    setTimeout(() => (input.disabled = false), 500);
                };
                const b = document.createElement("button");
                b.dataset.testid = "sidebar:compose";
                b.textContent = "New message";
                b.onclick = () => (window.__clicks++, compose(null, "button"));
                document.body.append(b);
                if (event) document.addEventListener("open-composer-with-mailto", (e) => compose(e.detail, "event"));
                else window.addEventListener("hashchange", () => location.hash.startsWith("#mailto=") && compose({mailto: decodeURIComponent(location.hash.slice(8))}, "hash"));
            },
            {event, max},
        );
    };
    const opened = () => proton.evaluate(() => window.__opened);
    const withFiles = (n, count) => until(async () => (await opened())[n]?.files.length === count && (await opened()), 15000, `${count} file(s) in message ${n + 1}`).catch(async (e) => assert.fail(`${e.message}; opened: ${JSON.stringify(await opened())}`));
    const toast = (re) => until(async () => re.test(await shell.evaluate(() => document.body.innerText)), 15000, `toast ${re}`);
    /** A real file drag from outside the browser, at page coordinates. */
    const cdp = await app.context().newCDPSession(proton);
    const drag = async (type, x, y, paths) => cdp.send("Input.dispatchDragEvent", {type, x, y, data: {items: [], files: paths, dragOperationsMask: 1}});
    const drop = async (x, y, paths, shot) => {
        await drag("dragEnter", x, y, paths);
        await drag("dragOver", x, y, paths);
        await sleep(150);
        const overlay = await proton.evaluate(() => document.querySelector("[data-calyx-drop]")?.textContent ?? null);
        if (shot) await proton.screenshot({path: path.join(out, shot)});
        await drag("drop", x, y, paths);
        return overlay;
    };

    await check("a file Calyx was started with waits for sign-in, then opens a message with it attached", async () => {
        await toast(/open once you are signed in/);
        await mailbox();
        const o = await withFiles(0, 1);
        assert.equal(o.length, 1);
        assert.deepEqual(o[0].files, [["Contract – final (2) & co.docx", "SYNTHETIC-CONTRACT"]]);
        assert.equal(o[0].mailto, null);
        await sleep(300);
        assert.equal(await proton.evaluate(() => document.querySelectorAll("[data-calyx-attach]").length), 0, "no mark left in the page");
        assert.equal(await app.evaluate(({webContents}) => webContents.getAllWebContents().some((w) => w.debugger.isAttached())), false, "debugger released");
    });

    await check("several files selected in Explorer (one start each) go into one message", async () => {
        await mailbox();
        const codes = await Promise.all([again("--", contract), again("--", notes), again("--", third)]);
        assert.deepEqual(codes, [0, 0, 0]);
        const o = await withFiles(0, 3);
        await sleep(1500);
        assert.equal((await opened()).length, 1);
        assert.deepEqual(o[0].files.map((f) => f[1]).sort(), ["SYNTHETIC-CONTRACT", "SYNTHETIC-NOTES", "SYNTHETIC-THIRD"]);
    });

    await check("files dropped on the desktop icon (all in one start, relative paths too) work", async () => {
        await mailbox();
        await again(contract, "notes.txt");
        assert.equal((await withFiles(0, 2)).length, 1);
    });

    await check("an e-mail link opens a message with recipient, subject and text", async () => {
        await mailbox();
        await again("--mail-link", "--", "mailto:ann@example.com?subject=Hello%20there&body=Line%201%0ALine%202&cc=bob+tag@example.com");
        const o = await until(async () => (await opened()).length && (await opened()), 15000, "message");
        const u = new URL(o[0].mailto);
        assert.equal(decodeURIComponent(u.pathname), "ann@example.com");
        assert.match(o[0].mailto, /subject=Hello%20there/);
        assert.match(o[0].mailto, /body=Line%201%0ALine%202/);
        assert.match(o[0].mailto, /cc=bob%2Btag@example\.com/);
        assert.equal(o[0].how, "event");
    });

    await check("an e-mail link can never attach a file", async () => {
        await mailbox();
        await again("--mail-link", "--", `mailto:eve@example.com?attach=${contract}&attachment=${notes}`, contract);
        const o = await until(async () => (await opened()).length && (await opened()), 15000, "message");
        await sleep(2500);
        assert.deepEqual((await opened())[0].files, []);
        assert.equal((await opened()).length, 1);
        assert.doesNotMatch(o[0].mailto, /attach|Contract/i);
    });

    await check("files dropped anywhere on the mailbox start a new message", async () => {
        await mailbox();
        const overlay = await drop(200, 300, [contract, notes], "80-drop-overlay.png");
        assert.match(overlay ?? "", /Drop to attach to a new message/);
        const o = await withFiles(0, 2);
        assert.equal(o.length, 1);
        assert.deepEqual(o[0].files.map((f) => f[1]).sort(), ["SYNTHETIC-CONTRACT", "SYNTHETIC-NOTES"]);
        assert.equal(await proton.evaluate(() => !!document.querySelector("[data-calyx-drop]")), false, "hint removed");
    });

    await check("the drop hint goes away when the drag is cancelled", async () => {
        await mailbox();
        await drag("dragEnter", 200, 200, [notes]);
        await drag("dragOver", 200, 200, [notes]);
        assert.ok(await proton.evaluate(() => !!document.querySelector("[data-calyx-drop]")));
        await drag("dragCancel", 200, 200, [notes]);
        await until(() => proton.evaluate(() => !document.querySelector("[data-calyx-drop]")), 3000, "hint removed");
    });

    await check("a drop on an open message is left to Proton", async () => {
        await mailbox();
        await proton.locator('[data-testid="sidebar:compose"]').click();
        await proton.evaluate(() => {
            window.__protonDrop = 0;
            const s = document.querySelector("section.composer");
            s.addEventListener("dragover", (e) => e.preventDefault());
            s.addEventListener("drop", (e) => (e.preventDefault(), window.__protonDrop++));
        });
        const box = await proton.locator("section.composer").boundingBox();
        const overlay = await drop(box.x + 100, box.y + 120, [notes]);
        assert.equal(overlay, null);
        await sleep(800);
        assert.equal(await proton.evaluate(() => window.__protonDrop), 1);
        assert.equal((await opened()).length, 1);
    });

    await check("nothing is taken over on the sign-in page", async () => {
        await proton.goto("https://mail.proton.me/robots.txt");
        await proton.waitForLoadState("load");
        await sleep(400);
        assert.equal(await drop(200, 200, [notes]), null);
    });

    await check("folders are explained, not attached", async () => {
        await mailbox();
        await again(path.join(files, "A folder"));
        await toast(/Folders can't be attached/);
        await drop(200, 300, [path.join(files, "A folder")]);
        await until(() => proton.evaluate(() => /Folders can't be attached/.test(document.body.innerText)), 5000, "message on the page");
        assert.equal((await opened()).length, 0);
    });

    await check("when Proton opens no more messages, the user is told and open ones are left alone", async () => {
        await mailbox({max: 1});
        await proton.locator('[data-testid="sidebar:compose"]').click();
        await again(contract);
        await toast(/did not open a new message/);
        assert.equal((await opened()).length, 1);
        assert.deepEqual((await opened())[0].files, []);
    });

    await check("if Proton drops the event, its button and link format are used", async () => {
        await mailbox({event: false});
        await again(contract);
        assert.equal((await withFiles(0, 1))[0].how, "button");
        await again("--mail-link", "--", "mailto:ann@example.com?subject=Hi");
        const o = await until(async () => (await opened()).length === 2 && (await opened()), 20000, "second message");
        assert.deepEqual([o[1].how, o[1].mailto], ["hash", "mailto:ann@example.com?subject=Hi"]);
    });

    if (process.platform === "win32") {
        const query = (key, ...rest) => {
            try {
                return execFileSync("reg.exe", ["query", `${regRoot}\\${key}`, ...rest], {encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]});
            } catch {
                return null;
            }
        };
        const menu = "Classes\\*\\shell\\Calyx.Send";
        await check("Windows entries are written for the user and follow the settings", async () => {
            await until(() => query("RegisteredApplications", "/v", "Calyx"), 10000, "entries");
            assert.match(query(menu, "/ve"), /Send with Calyx/);
            assert.match(query(`${menu}\\command`, "/ve"), /"[^"]+electron\.exe" -- "%1"/i);
            assert.match(query("Classes\\Calyx.Url.mailto\\shell\\open\\command", "/ve"), /"[^"]+electron\.exe" --mail-link -- "%1"/i);
            assert.match(query("Calyx\\Capabilities\\URLAssociations", "/v", "mailto"), /Calyx\.Url\.mailto/);
            await shell.evaluate(() => window.calyx.invoke("prefs:set", {windows: {sendMenu: false, mailLinks: false}}));
            await until(() => query(menu) === null && query("Classes\\Calyx.Url.mailto") === null && query("Calyx") === null && query("RegisteredApplications", "/v", "Calyx") === null, 10000, "entries removed");
            await shell.evaluate(() => window.calyx.invoke("prefs:set", {windows: {sendMenu: true, mailLinks: true}}));
            await until(() => query(menu) && query("RegisteredApplications", "/v", "Calyx"), 10000, "entries back");
        });
        await check("Settings → Window & startup offers the switches", async () => {
            await shell.evaluate(() => window.calyx.invoke("app:action", "open-settings"));
            await sleep(500);
            await shell.locator(".nav-item", {hasText: "Window & startup"}).click();
            await sleep(400);
            await shell.locator('[data-key="win-defaults"]').scrollIntoViewIfNeeded();
            await shell.screenshot({path: path.join(out, "81-settings-send.png")});
            assert.equal(await shell.locator('[data-key="win-defaults"]').isEnabled(), true);
        });
    }
} finally {
    await Promise.race([app.close().catch(() => undefined), sleep(15000)]);
    if (process.platform === "win32") {
        try {
            execFileSync("reg.exe", ["delete", regRoot, "/f"], {stdio: "ignore"});
        } catch {
            /* nothing was written */
        }
    }
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} send checks passed`);
fs.writeFileSync(path.join(out, "send-results.json"), JSON.stringify(results, null, 2));
process.exit(failed.length ? 1 : 0);
