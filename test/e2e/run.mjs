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
