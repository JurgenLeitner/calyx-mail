// Smoke test of the packaged Windows/Linux build (release/*-unpacked).
// Uses a throw-away data folder via PORTABLE_EXECUTABLE_DIR and connects over CDP
// (allowed only together with --calyx-devtools). Never signs in.
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {chromium} from "playwright-core";

const root = path.resolve(import.meta.dirname, "..", "..");
const macApp = process.arch === "arm64" ? "mac-arm64" : "mac";
const exe =
    process.platform === "win32"
        ? path.join(root, "release", "win-unpacked", "Calyx.exe")
        : process.platform === "darwin"
          ? path.join(root, "release", macApp, "Calyx.app", "Contents", "MacOS", "Calyx")
          : path.join(root, "release", "linux-unpacked", "calyx");
const dataParent = path.join(root, "test", ".profiles", `packaged-${Date.now()}`);
fs.mkdirSync(dataParent, {recursive: true});
const out = path.join(root, "test", ".artifacts");
fs.mkdirSync(out, {recursive: true});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// macOS: the Keychain note waits for a click; mark it as seen for this version.
if (process.platform === "darwin") {
    const {version} = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
    fs.mkdirSync(path.join(dataParent, "Calyx-data"), {recursive: true});
    fs.writeFileSync(path.join(dataParent, "Calyx-data", "keychain-note.json"), JSON.stringify({version}));
}

// 1. Debug switches without the unlock flag must be refused.
{
    const p = spawn(exe, ["--remote-debugging-port=9334"], {env: {...process.env, PORTABLE_EXECUTABLE_DIR: dataParent}});
    const code = await new Promise((r) => {
        const t = setTimeout(() => {
            p.kill();
            r("still running");
        }, 15000);
        p.on("exit", (c) => {
            clearTimeout(t);
            r(c);
        });
    });
    assert.equal(code, 1, `expected refusal exit code 1, got ${code}`);
    console.log("  ok   packaged build refuses remote debugging without --calyx-devtools");
}

// 2. Launch for real and inspect.
const t0 = Date.now();
const proc = spawn(exe, ["--calyx-devtools", "--remote-debugging-port=9333"], {env: {...process.env, PORTABLE_EXECUTABLE_DIR: dataParent}});
let browser;
for (let i = 0; i < 40 && !browser; i++) {
    try {
        browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
    } catch {
        await sleep(500);
    }
}
assert.ok(browser, "could not connect");
let shell, proton;
for (let i = 0; i < 60 && !(shell && proton); i++) {
    const pages = browser.contexts().flatMap((c) => c.pages());
    shell = pages.find((p) => p.url().startsWith("calyx://"));
    proton = pages.find((p) => /proton\.me/.test(p.url()));
    if (!(shell && proton)) await sleep(500);
}
assert.ok(shell && proton, "pages not found");
await proton.waitForLoadState("load");
const startupMs = Date.now() - t0;
await sleep(3000);
const accent = await proton.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--calyx-accent").trim());
assert.match(accent, /^#[0-9a-f]{6}$/);
console.log(`  ok   packaged app loads Proton and injects styling (ready in ${startupMs} ms)`);
const info = await shell.evaluate(() => window.calyx.invoke("app:info"));
assert.equal(info.packaged, true);
assert.equal(info.portable, true);
console.log(`  ok   data folder is ${path.relative(root, info.dataDir)}`);
await proton.screenshot({path: path.join(out, "30-packaged-proton.png")});
const report = await shell.evaluate(() => window.calyx.invoke("storage:report"));
fs.writeFileSync(path.join(out, "packaged-storage-report.json"), JSON.stringify(report, null, 2));
console.log(`  ok   storage after first launch: ${(report.total / 1048576).toFixed(1)} MB data, install ${(report.installSize / 1048576).toFixed(0)} MB`);
// 3. Attachment viewer: bundled renderers load from the app archive (synthetic PDF only).
{
    const {makePdf} = await import("./fixtures.mjs");
    const pdf = makePdf(["PACKAGEDMARK viewer"]);
    await proton.goto("https://mail.proton.me/robots.txt");
    await proton.waitForLoadState("load");
    await sleep(800);
    await proton.evaluate((b64) => {
        document.body.replaceChildren();
        const footer = document.createElement("div");
        footer.dataset.testid = "message-attachments";
        const item = document.createElement("div");
        item.dataset.testid = "attachment-item";
        const p = document.createElement("button");
        p.dataset.testid = "attachment-item:Smoke.pdf--primary-action";
        p.textContent = "Smoke.pdf";
        const d = document.createElement("button");
        d.dataset.testid = "attachment-item:Smoke.pdf--secondary-action";
        d.onclick = () => {
            const bin = atob(b64);
            const u8 = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
            const a = document.createElement("a");
            a.href = URL.createObjectURL(new Blob([u8], {type: "application/pdf"}));
            a.download = "Smoke.pdf";
            a.dispatchEvent(new MouseEvent("click"));
        };
        item.append(p, d);
        footer.append(item);
        document.body.append(footer);
    }, pdf.toString("base64"));
    await proton.locator('[data-testid="attachment-item:Smoke.pdf--primary-action"]').click();
    let viewer;
    for (let i = 0; i < 40 && !viewer; i++) {
        viewer = browser.contexts().flatMap((c) => c.pages()).find((p) => p.url().startsWith("calyx://viewer/"));
        if (!viewer) await sleep(250);
    }
    assert.ok(viewer, "viewer window did not open");
    let text = "";
    for (let i = 0; i < 60 && !text.includes("PACKAGEDMARK"); i++) {
        const frame = viewer.frames().find((f) => f.url().startsWith("calyx://render/"));
        text = (await frame?.evaluate(() => document.querySelector(".textLayer")?.textContent ?? "").catch(() => "")) ?? "";
        if (!text.includes("PACKAGEDMARK")) await sleep(250);
    }
    assert.match(text, /PACKAGEDMARK viewer/);
    await viewer.screenshot({path: path.join(out, "31-packaged-viewer.png")});
    await viewer.close();
    console.log("  ok   packaged attachment viewer renders a PDF with pdf.js from the app archive");
}

await browser.close().catch(() => undefined);
proc.kill();
await sleep(1500);
fs.rmSync(dataParent, {recursive: true, force: true});
console.log("packaged smoke test passed");
