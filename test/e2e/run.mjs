// End-to-end smoke test of the real application with a throw-away synthetic profile.
//
// It never signs in: it only loads Proton's public sign-in page, so no mailbox
// or credentials are ever touched. Run: npm run test:e2e
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {_electron as electron} from "playwright-core";

const root = path.resolve(import.meta.dirname, "..", "..");
const profile = path.join(root, "test", ".profiles", `e2e-${Date.now()}`);
const out = path.join(root, "test", ".artifacts");
fs.mkdirSync(out, {recursive: true});

const results = [];
const check = async (name, fn) => {
    try {
        await fn();
        results.push({name, ok: true});
        console.log(`  ok   ${name}`);
    } catch (e) {
        results.push({name, ok: false, error: String(e?.message ?? e)});
        console.log(`  FAIL ${name}\n       ${String(e?.message ?? e).split("\n")[0]}`);
    }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Proton redirects mail.proton.me -> account.proton.me on first load; retry evaluations across that navigation.
const evalSettled = async (page, fn) => {
    for (let i = 0; ; i++) {
        try {
            return await page.evaluate(fn);
        } catch (e) {
            if (i >= 5 || !/context was destroyed|navigation/i.test(String(e))) throw e;
            await page.waitForLoadState("load").catch(() => undefined);
            await sleep(500);
        }
    }
};

const app = await electron.launch({
    args: ["."],
    cwd: root,
    env: {
        ...process.env,
        CALYX_TEST_PROFILE: profile,
        CALYX_LOG_LEVEL: "debug",
        // Shortcut tests write into the throw-away profile, never the real desktop or Start menu.
        CALYX_TEST_DESKTOP_DIR: path.join(profile, "_desktop"),
        CALYX_TEST_LAUNCHER_DIR: path.join(profile, "_launcher"),
    },
    timeout: 60_000,
});

const hosts = new Set();
const watchRequests = (page) => page.on("request", (r) => {
    try {
        const u = new URL(r.url());
        if (u.protocol.startsWith("http") || u.protocol.startsWith("ws")) hosts.add(u.hostname);
    } catch {}
});

try {
    const shell = await app.firstWindow();
    await shell.waitForLoadState("domcontentloaded");

    // Find the Proton web contents (a WebContentsView, exposed as its own page).
    let proton = null;
    for (let i = 0; i < 60 && !proton; i++) {
        proton = app.windows().find((p) => /proton\.me/.test(p.url()));
        if (!proton) await sleep(500);
    }
    if (proton) watchRequests(proton);

    await check("shell loads from calyx://app with the title bar", async () => {
        assert.match(shell.url(), /^calyx:\/\/app\/renderer\/index\.html$/);
        assert.equal(await shell.locator("#titlebar").isVisible(), true);
    });

    await check("shell has no Node.js and only the narrow bridge", async () => {
        const r = await shell.evaluate(() => ({req: typeof require, proc: typeof process, bridge: Object.keys(window.calyx ?? {}).sort().join(",")}));
        assert.deepEqual(r, {req: "undefined", proc: "undefined", bridge: "invoke,on"});
    });

    await check("Proton page is loaded from Proton directly", async () => {
        assert.ok(proton, "no proton page found");
        await proton.waitForURL(/account\.proton\.me|mail\.proton\.me\/u\//, {timeout: 30_000}).catch(() => undefined);
        await proton.waitForLoadState("load");
        assert.match(new URL(proton.url()).hostname, /^(mail|account)\.proton\.me$/);
    });

    await check("Proton page has no Node.js, no bridge, no preload", async () => {
        const r = await evalSettled(proton, () => ({req: typeof require, proc: typeof process, calyx: typeof window.calyx}));
        assert.deepEqual(r, {req: "undefined", proc: "undefined", calyx: "undefined"});
    });

    await check("presentation layer (CSS tokens) is injected into Proton", async () => {
        await sleep(4000);
        const v = await proton.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--calyx-accent").trim());
        assert.match(v, /^#[0-9a-f]{6}$/);
    });

    await shell.screenshot({path: path.join(out, "01-shell-titlebar.png")});
    await proton.screenshot({path: path.join(out, "02-proton-signin-themed-light.png")});

    await check("user agent hides Electron and app tokens", async () => {
        const ua = await proton.evaluate(() => navigator.userAgent);
        assert.doesNotMatch(ua, /Electron|calyx/i);
    });

    await check("dark theme switch re-themes Proton and the shell", async () => {
        await shell.evaluate(() => window.calyx.invoke("prefs:set", {appearance: {theme: "graphite-dark"}}));
        await sleep(1200);
        const bg = await proton.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--background-norm").trim());
        assert.equal(bg, "#1d2023");
        assert.equal(await shell.evaluate(() => document.documentElement.dataset.mode), "dark");
    });
    await proton.screenshot({path: path.join(out, "03-proton-signin-themed-dark.png")});

    await check("safe mode removes all Calyx styling", async () => {
        await shell.evaluate(() => window.calyx.invoke("app:action", "enter-safe-mode"));
        await sleep(800);
        const v = await proton.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--calyx-accent").trim());
        assert.equal(v, "");
        await shell.evaluate(() => window.calyx.invoke("app:action", "exit-safe-mode"));
        await sleep(800);
        const v2 = await proton.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--calyx-accent").trim());
        assert.notEqual(v2, "");
    });

    // Settings screens.
    await shell.evaluate(() => window.calyx.invoke("prefs:set", {appearance: {theme: "warm-light"}}));
    await shell.evaluate(() => window.calyx.invoke("app:action", "open-settings"));
    await sleep(800);
    await check("settings panel opens", async () => assert.equal(await shell.locator("#settings").isVisible(), true));
    const sections = ["Appearance", "Mailbox layout", "Notifications", "Window & startup", "Attachments", "Storage", "Privacy & security", "About"];
    for (const [i, label] of sections.entries()) {
        await shell.locator(".nav-item", {hasText: label}).click();
        await sleep(label === "Storage" ? 2500 : 500);
        await shell.screenshot({path: path.join(out, `1${i}-settings-${label.toLowerCase().replace(/[^a-z]+/g, "-")}.png`)});
    }
    await shell.locator(".nav-item", {hasText: "Appearance"}).click();
    await sleep(400);
    // Change the theme from outside the panel (as the title-bar toggle does); the panel must follow.
    await shell.evaluate(() => window.calyx.invoke("prefs:set", {appearance: {theme: "soft-dark"}}));
    await sleep(800);
    await check("settings panel follows preference changes made elsewhere", async () => {
        const checked = await shell.locator('.segmented button[aria-checked="true"]').first().textContent();
        assert.equal(checked, "Dark");
    });
    await shell.screenshot({path: path.join(out, "20-settings-appearance-dark.png")});

    await check("storage report measures the profile and finds no mailbox archive", async () => {
        const r = await shell.evaluate(() => window.calyx.invoke("storage:report"));
        assert.ok(r.total > 0 && r.total < 200 * 1024 * 1024, `total ${r.total}`);
        assert.equal(r.searchIndexPresent, false);
        assert.ok(r.installSize > 0);
        fs.writeFileSync(path.join(out, "storage-report.json"), JSON.stringify(r, null, 2));
    });

    await check("cache cleanup works", async () => {
        const before = await shell.evaluate(() => window.calyx.invoke("storage:report"));
        const after = await shell.evaluate(() => window.calyx.invoke("storage:clear", "cache"));
        assert.ok(after.breakdown.httpCache <= before.breakdown.httpCache);
    });

    await check("desktop and launcher shortcuts can be added and removed", async () => {
        if (process.platform === "darwin") {
            // macOS has no shortcut files to manage: the app must refuse politely.
            const st = await shell.evaluate(() => window.calyx.invoke("shortcuts:status"));
            assert.equal(st.canManage, false);
            const r = await shell.evaluate(() => window.calyx.invoke("shortcuts:set", "desktop", true).then(() => "accepted", () => "rejected"));
            assert.equal(r, "rejected");
            return;
        }
        const before = await shell.evaluate(() => window.calyx.invoke("shortcuts:status"));
        assert.equal(before.desktop, false);
        const added = await shell.evaluate(() => window.calyx.invoke("shortcuts:set", "desktop", true));
        assert.equal(added.desktop, true);
        const file = path.join(profile, "_desktop", process.platform === "win32" ? "Calyx.lnk" : "calyx.desktop");
        assert.ok(fs.existsSync(file), "shortcut file missing");
        const launcher = await shell.evaluate(() => window.calyx.invoke("shortcuts:set", "launcher", true));
        assert.equal(launcher.launcher, true);
        const removed = await shell.evaluate(async () => {
            await window.calyx.invoke("shortcuts:set", "launcher", false);
            return window.calyx.invoke("shortcuts:set", "desktop", false);
        });
        assert.deepEqual([removed.desktop, removed.launcher, fs.existsSync(file)], [false, false, false]);
        const bad = await shell.evaluate(() => window.calyx.invoke("shortcuts:set", "../../evil", true).then(() => "accepted", () => "rejected"));
        assert.equal(bad, "rejected");
    });

    await check("minimise to tray hides the window; tray restore brings it back", async () => {
        await shell.evaluate(() => window.calyx.invoke("prefs:set", {tray: {enabled: true, minimizeToTray: true}}));
        await sleep(300);
        const hidden = await app.evaluate(async ({BrowserWindow}) => {
            const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().startsWith("calyx://app"));
            w.minimize();
            await new Promise((r) => setTimeout(r, 800));
            return w.isVisible();
        });
        assert.equal(hidden, false);
        await shell.evaluate(() => window.calyx.invoke("prefs:set", {tray: {minimizeToTray: false}}));
        const shown = await app.evaluate(async ({BrowserWindow}) => {
            const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().startsWith("calyx://app"));
            if (w.isMinimized()) w.restore();
            w.show();
            await new Promise((r) => setTimeout(r, 500));
            return w.isVisible() && !w.isMinimized();
        });
        assert.equal(shown, true);
    });

    await check("closing to the tray keeps the taskbar icon (setting), or hides the window when off", async () => {
        if (process.platform === "darwin") return;
        const closeAndLook = async () =>
            app.evaluate(async ({BrowserWindow}) => {
                const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().startsWith("calyx://app"));
                w.close();
                await new Promise((r) => setTimeout(r, 800));
                const r = {exists: !w.isDestroyed(), visible: w.isVisible(), minimized: w.isMinimized()};
                if (w.isMinimized()) w.restore();
                w.show();
                await new Promise((r2) => setTimeout(r2, 400));
                return r;
            });
        await shell.evaluate(() => window.calyx.invoke("prefs:set", {tray: {enabled: true, closeToTray: true, keepTaskbarIcon: true}}));
        await sleep(300);
        const kept = await closeAndLook();
        assert.equal(kept.exists, true);
        // Minimised (still on the taskbar), not hidden. Electron reports a minimised window as not visible.
        assert.ok(kept.minimized || kept.visible, `the window stays on the taskbar: ${JSON.stringify(kept)}`);
        await shell.evaluate(() => window.calyx.invoke("prefs:set", {tray: {keepTaskbarIcon: false}}));
        await sleep(300);
        const hidden = await closeAndLook();
        assert.deepEqual([hidden.exists, hidden.visible, hidden.minimized], [true, false, false], "hidden completely");
        await shell.evaluate(() => window.calyx.invoke("prefs:set", {tray: {closeToTray: false, keepTaskbarIcon: true}}));
    });

    // Synthetic page on mail.proton.me (robots.txt) for the right-click menu and link hints.
    await proton.goto("https://mail.proton.me/robots.txt");
    await proton.waitForLoadState("load");
    await proton.evaluate(() => {
        document.body.innerHTML = "";
        document.body.style.cssText = "font: 16px sans-serif; padding: 40px";
        const ta = document.createElement("textarea");
        ta.id = "t";
        ta.spellcheck = true;
        ta.style.cssText = "width: 500px; height: 80px; font: 18px sans-serif";
        const out = document.createElement("a");
        out.id = "out";
        out.href = "https://example.com/some/path?x=1";
        out.textContent = "an outside link";
        const inApp = document.createElement("a");
        inApp.id = "inapp";
        inApp.href = "https://mail.proton.me/u/0/inbox";
        inApp.textContent = "a Proton link";
        const p = document.createElement("p");
        p.append(out, " · ", inApp);
        document.body.append(ta, p);
    });
    await app.evaluate(({Menu}) => {
        const build = Menu.buildFromTemplate.bind(Menu);
        globalThis.__calyxMenus = [];
        Menu.buildFromTemplate = (t) => {
            globalThis.__calyxMenus.push(t);
            const m = build(t);
            m.popup = () => undefined;
            return m;
        };
    });
    const lastMenu = () =>
        app.evaluate(() => {
            const t = globalThis.__calyxMenus.at(-1) ?? [];
            const flat = (items) => items.map((i) => ({label: i.label ?? `(${i.type})`, enabled: i.enabled !== false, checked: i.checked, submenu: i.submenu ? flat(i.submenu) : undefined}));
            return flat(t);
        });
    const rightClick = async (selector, offsetX = 10) => {
        const n = await app.evaluate(() => globalThis.__calyxMenus.length);
        const box = await proton.locator(selector).boundingBox();
        await proton.mouse.click(box.x + offsetX, box.y + box.height / 2, {button: "right"});
        for (let i = 0; i < 20 && (await app.evaluate(() => globalThis.__calyxMenus.length)) === n; i++) await sleep(100);
        return lastMenu();
    };

    await check("right-click on a link offers open in browser and copy; Copy link works", async () => {
        const m = await rightClick("#out");
        // macOS also selects the word under the pointer, which adds a Copy group after these.
        assert.deepEqual(m.map((i) => i.label).slice(0, 2), ["Open link in browser", "Copy link"], `menu: ${m.map((i) => i.label)}`);
        const copied = await app.evaluate(({clipboard}) => {
            clipboard.writeText("");
            globalThis.__calyxMenus.at(-1).find((i) => i.label === "Copy link").click();
            return clipboard.readText();
        });
        assert.equal(copied, "https://example.com/some/path?x=1");
        const inApp = await rightClick("#inapp");
        assert.equal(inApp[0]?.label, "Copy link", `menu: ${inApp.map((i) => i.label)}`);
        assert.ok(!inApp.some((i) => i.label === "Open link in browser"), "Proton's own links are not sent to the browser");
    });

    await check("right-click in a text field: edit commands, spelling suggestions and languages", async () => {
        await shell.evaluate((on) => window.calyx.invoke("prefs:set", {privacy: {spellcheck: on}}), process.platform !== "linux");
        await sleep(300);
        await proton.locator("#t").click();
        await proton.keyboard.type("This sentense has a mistake ");
        await sleep(1500);
        // Right-click on "sentense" (the second word).
        const m = await rightClick("#t", 70);
        const labels = m.map((i) => i.label);
        for (const l of ["Cut", "Copy", "Paste", "Select all", "Spelling"]) assert.ok(labels.includes(l), `${l} in ${labels}`);
        const spelling = m.find((i) => i.label === "Spelling").submenu.map((i) => i.label);
        assert.equal(spelling[0], "Check spelling");
        if (process.platform !== "darwin") assert.ok(["English", "Russian", "French", "Spanish", "German"].every((l) => spelling.includes(l)));
        if (process.platform === "win32") {
            assert.ok(labels.includes("Add to dictionary"), `misspelling found: ${labels}`);
            assert.ok(labels.includes("sentence"), `suggestion offered: ${labels}`);
        } else {
            console.log(`       spelling on ${process.platform}: ${labels.slice(0, 4).join(", ")}`);
        }
        await app.evaluate(({clipboard}) => clipboard.writeText(""));
        const empty = await rightClick("#t", 70);
        assert.equal(empty.find((i) => i.label === "Paste")?.enabled, false, "Paste is greyed with an empty clipboard");
        // Adding a language from the menu changes the preference.
        if (process.platform !== "darwin" && process.platform !== "linux") {
            await app.evaluate(() => globalThis.__calyxMenus.at(-1).find((i) => i.label === "Spelling").submenu.find((i) => i.label === "French").click());
            await sleep(300);
            const langs = await shell.evaluate(() => window.calyx.invoke("prefs:get").then((p) => p.privacy.spellLanguages));
            assert.deepEqual(langs, ["en", "fr"]);
            await shell.evaluate(() => window.calyx.invoke("prefs:set", {privacy: {spellLanguages: ["en"]}}));
        }
        await proton.keyboard.press("Escape");
    });

    await check("hovering a link shows where it leads; Proton links and the off switch show nothing", async () => {
        const hint = () => proton.evaluate(() => {
            const el = document.getElementById("calyx-link-hint");
            return el && getComputedStyle(el).display !== "none" ? el.textContent : null;
        });
        await proton.hover("#out");
        await sleep(400);
        const shown = await hint();
        assert.equal(shown, "https://example.com/some/path?x=1  ·  Click to open in your browser", `hint: ${JSON.stringify(shown)}`);
        await proton.screenshot({path: path.join(out, "05-link-hint.png")});
        await proton.mouse.move(5, 300);
        await sleep(400);
        assert.equal(await hint(), null, "step 1");
        await proton.hover("#inapp");
        await sleep(400);
        assert.equal(await hint(), null, "step 2");
        await shell.evaluate(() => window.calyx.invoke("prefs:set", {privacy: {linkHints: false}}));
        await sleep(200);
        await proton.hover("#out");
        await sleep(400);
        assert.equal(await hint(), null, "step 3");
        await shell.evaluate(() => window.calyx.invoke("prefs:set", {privacy: {linkHints: true}}));
    });

    await check("IPC rejects unknown actions and channels", async () => {
        const r = await shell.evaluate(async () => {
            const a = await window.calyx.invoke("app:action", "rm -rf").then(() => "accepted", () => "rejected");
            const b = await window.calyx.invoke("shell:exec").then(() => "accepted", () => "rejected");
            return [a, b];
        });
        assert.deepEqual(r, ["rejected", "rejected"]);
    });

    await check("all network traffic from the Proton view goes to Proton hosts", async () => {
        const foreign = [...hosts].filter((h) => !/(^|\.)proton\.me$|(^|\.)protonmail\.(com|ch)$/.test(h));
        assert.deepEqual(foreign, []);
    });

    await check("network diagnostics report", async () => {
        const d = await shell.evaluate(() => window.calyx.invoke("diag:network"));
        fs.writeFileSync(path.join(out, "network-diagnostics.json"), JSON.stringify({...d, observedHosts: [...hosts]}, null, 2));
        assert.ok(typeof d.blockedTelemetry === "number");
    });
} finally {
    await app.close().catch(() => undefined);
}

// Inspect what the synthetic profile left on disk.
const files = [];
const walk = (d) => {
    for (const e of fs.readdirSync(d, {withFileTypes: true})) {
        const f = path.join(d, e.name);
        if (e.isDirectory()) walk(f);
        else files.push({file: path.relative(profile, f), size: fs.statSync(f).size});
    }
};
walk(profile);
const total = files.reduce((a, b) => a + b.size, 0);
fs.writeFileSync(path.join(out, "profile-inventory.json"), JSON.stringify({total, files}, null, 2));
await check("no crash dumps remain and log contains no addresses or URLs with paths", async () => {
    assert.equal(files.filter((f) => /Crashpad[\\/](reports|completed|pending)[\\/]/.test(f.file)).length, 0);
    const logFile = path.join(profile, "logs", "calyx.log");
    if (fs.existsSync(logFile)) {
        const log = fs.readFileSync(logFile, "utf8");
        assert.doesNotMatch(log, /@[a-z0-9-]+\.[a-z]{2,}/i);
        assert.doesNotMatch(log, /https?:\/\/[^\s/]+\/[^…\s]/);
    }
});

console.log(`\nprofile after run: ${(total / 1024 / 1024).toFixed(1)} MB in ${files.length} files`);
const failed = results.filter((r) => !r.ok);
console.log(`${results.length - failed.length}/${results.length} checks passed`);
fs.writeFileSync(path.join(out, "e2e-results.json"), JSON.stringify(results, null, 2));
fs.rmSync(profile, {recursive: true, force: true});
process.exit(failed.length ? 1 : 0);
