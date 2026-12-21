// End-to-end tests of the attachment viewer with synthetic attachments only.
//
// The Proton view loads a static page on mail.proton.me (robots.txt, no sign-in,
// no mailbox) into which the test injects markup shaped like Proton's attachment
// list, whose Download buttons behave like Proton's (an in-memory blob: URL handed
// to the browser via an <a download> click). Nothing here touches a real mailbox.
//
// Covers: click-to-preview, every renderer, simultaneous viewers, switching,
// find/zoom/pages, explicit download, open-in-app temp copies, memory release,
// no cumulative disk use, normal shutdown, forced termination and the
// temporary-file fallback.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {_electron as electron} from "playwright-core";

import {buildFixtures} from "./fixtures.mjs";

const root = path.resolve(import.meta.dirname, "..", "..");
const stamp = Date.now();
const profile = path.join(root, "test", ".profiles", `viewer-${stamp}`);
const saveDir = path.join(root, "test", ".profiles", `viewer-saves-${stamp}`);
const out = path.join(root, "test", ".artifacts");
fs.mkdirSync(out, {recursive: true});
const tempDir = path.join(profile, "Preview Temp");

const marker = `CALYXMARK${crypto.randomBytes(6).toString("hex")}`;
const fixtures = buildFixtures(marker);
const big = ["Large log.txt", "text/plain", Buffer.from(`${marker} large\n`.repeat(1) + "0123456789abcdef".repeat(6 * 1024 * 64))];
const all = [...fixtures, big];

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
const until = async (fn, ms = 20000, what = "condition") => {
    const end = Date.now() + ms;
    let last;
    while (Date.now() < end) {
        try {
            last = await fn();
            if (last) return last;
        } catch {
            /* retry */
        }
        await sleep(150);
    }
    throw new Error(`timed out waiting for ${what}`);
};

const launch = (extraEnv = {}) =>
    electron.launch({
        args: ["."],
        cwd: root,
        env: {...process.env, CALYX_TEST_PROFILE: profile, CALYX_TEST_SAVE_DIR: saveDir, CALYX_TEST_NO_EXTERNAL: "1", CALYX_LOG_LEVEL: "debug", ...extraEnv},
        timeout: 60_000,
    });

/** path → size for every file under d (for explaining any growth). */
const fileSizes = (d, base = d, out = {}) => {
    if (!fs.existsSync(d)) return out;
    for (const e of fs.readdirSync(d, {withFileTypes: true})) {
        const f = path.join(d, e.name);
        try {
            if (e.isDirectory()) fileSizes(f, base, out);
            else out[path.relative(base, f)] = fs.statSync(f).size;
        } catch {
            /* vanished */
        }
    }
    return out;
};
const dirSize = (d) => {
    let t = 0;
    if (!fs.existsSync(d)) return 0;
    for (const e of fs.readdirSync(d, {withFileTypes: true})) {
        const f = path.join(d, e.name);
        try {
            t += e.isDirectory() ? dirSize(f) : fs.statSync(f).size;
        } catch {
            /* vanished */
        }
    }
    return t;
};
/** Files in the profile containing the marker (UTF-8 or UTF-16LE). */
const markerHits = (d) => {
    const needles = [Buffer.from(marker, "utf8"), Buffer.from(marker, "utf16le")];
    const hits = [];
    const walk = (dir) => {
        for (const e of fs.readdirSync(dir, {withFileTypes: true})) {
            const f = path.join(dir, e.name);
            if (e.isDirectory()) walk(f);
            else {
                try {
                    const b = fs.readFileSync(f);
                    if (needles.some((n) => b.includes(n))) hits.push(path.relative(profile, f));
                } catch {
                    /* locked by Chromium: skip */
                }
            }
        }
    };
    if (fs.existsSync(d)) walk(d);
    return hits;
};
const tempFiles = () => {
    const list = [];
    const walk = (d) => {
        if (!fs.existsSync(d)) return;
        for (const e of fs.readdirSync(d, {withFileTypes: true})) (e.isDirectory() ? walk : (f) => list.push(f))(path.join(d, e.name));
    };
    walk(tempDir);
    return list;
};

/** Find the Proton page, open a static mail.proton.me page and inject the synthetic attachment list. */
const prepareProton = async (app) => injectAttachments(await until(() => app.windows().find((p) => /proton\.me/.test(p.url())), 30000, "Proton view"));
const injectAttachments = async (proton) => {
    await proton.goto("https://mail.proton.me/robots.txt");
    await proton.waitForLoadState("load");
    await sleep(500);
    const payload = all.map(([name, mime, bytes]) => ({name, mime, b64: bytes.toString("base64"), size: bytes.length}));
    await proton.evaluate((files) => {
        // Imitates Proton's attachment footer and file-saver behaviour (40 s blob lifetime).
        document.body.replaceChildren();
        document.body.style.font = "14px sans-serif";
        const footer = document.createElement("div");
        footer.dataset.testid = "message-attachments";
        window.protonPreviewOpened = 0;
        for (const f of files) {
            const item = document.createElement("div");
            item.dataset.testid = "attachment-item";
            const primary = document.createElement("button");
            primary.dataset.testid = `attachment-item:${f.name}--primary-action`;
            primary.textContent = f.name;
            primary.addEventListener("click", () => (window.protonPreviewOpened += 1));
            const size = document.createElement("span");
            size.dataset.testid = "attachment-item:size";
            size.textContent = `${Math.max(1, Math.round(f.size / 1024))} KB`;
            const dl = document.createElement("button");
            dl.dataset.testid = `attachment-item:${f.name}--secondary-action`;
            dl.textContent = "↓";
            dl.addEventListener("click", () => {
                const bin = atob(f.b64);
                const bytes = new Uint8Array(bin.length);
                for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
                const url = URL.createObjectURL(new Blob([bytes], {type: f.mime}));
                const a = document.createElement("a");
                a.href = url;
                a.download = f.name;
                a.dispatchEvent(new MouseEvent("click"));
                setTimeout(() => URL.revokeObjectURL(url), 40000);
            });
            item.append(primary, size, dl);
            footer.append(item);
        }
        document.body.append(footer);

        // Imitates the attachment chips under a message in Proton's list: a click opens Proton's preview
        // (a portal on <body>) whose Download button saves the file.
        window.protonChipPreviews = [];
        const row = document.createElement("div");
        row.dataset.shortcutTarget = "item-container";
        row.dataset.elementId = "synthCHIPS01";
        row.addEventListener("click", () => (window.protonRowOpened = (window.protonRowOpened ?? 0) + 1));
        const chips = document.createElement("div");
        chips.dataset.testid = "attachment-thumbnails";
        for (const f of files.filter((x) => ["Report.pdf", "Minutes.docx", "Budget.xlsx"].includes(x.name))) {
            const chip = document.createElement("button");
            chip.dataset.testid = "attachment-thumbnail";
            chip.className = "attachment-thumbnail";
            const label = document.createElement("span");
            label.className = "attachment-thumbnail-name";
            label.textContent = f.name;
            chip.append(label);
            chip.addEventListener("click", (e) => {
                e.stopPropagation();
                document.querySelector('[data-testid="file-preview"]')?.remove();
                const fp = document.createElement("div");
                fp.dataset.testid = "file-preview";
                fp.style.cssText = "position:fixed;inset:0;background:#333;color:#fff";
                fp.textContent = `Proton preview of ${f.name}`;
                const dl = document.createElement("button");
                dl.dataset.testid = "file-preview:actions:download";
                const close = document.createElement("button");
                close.dataset.testid = "preview:button:close";
                close.addEventListener("click", () => fp.remove());
                const record = {name: f.name, visibleAtDownload: null};
                window.protonChipPreviews.push(record);
                dl.addEventListener("click", () => {
                    record.visibleAtDownload = getComputedStyle(fp).opacity !== "0";
                    const bin = atob(f.b64);
                    const bytes = new Uint8Array(bin.length);
                    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
                    const url = URL.createObjectURL(new Blob([bytes], {type: f.mime}));
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = f.name;
                    a.dispatchEvent(new MouseEvent("click"));
                    setTimeout(() => URL.revokeObjectURL(url), 40000);
                });
                fp.append(dl, close);
                // Proton renders the preview a moment after the click.
                setTimeout(() => document.body.append(fp), 50);
            });
            chips.append(chip);
        }
        row.append(chips);
        document.body.append(row);
    }, payload);
    return proton;
};

const viewers = (app) => app.windows().filter((p) => p.url().startsWith("calyx://viewer/"));
const renderFrame = (page) => page.frames().find((f) => f.url().startsWith("calyx://render/"));
const shellOf = (app) => app.windows().find((p) => p.url().startsWith("calyx://app/"));
const report = (app) => shellOf(app).evaluate(() => window.calyx.invoke("storage:report"));
const clickPrimary = (proton, name) => proton.locator(`[data-testid="attachment-item:${name}--primary-action"]`).click();

const waitNewViewer = async (app, before) => {
    const page = await until(() => viewers(app).find((p) => !before.includes(p)), 20000, "viewer window");
    await page.waitForLoadState("domcontentloaded");
    return page;
};
const waitShown = async (page, name) => {
    await until(async () => (await page.locator("#file-name").textContent()) === name, 20000, `${name} in title`);
    await until(async () => !(await page.locator("#overlay").evaluate((e) => e.classList.contains("show"))) || (await page.locator("#overlay .card").count()) > 0, 25000, `${name} rendered`);
};
const frameText = async (page) => (await renderFrame(page)?.evaluate(() => document.body.innerText + [...document.querySelectorAll("iframe")].map((f) => f.contentDocument?.body?.innerText ?? "").join(" "))) ?? "";
const switchTo = async (page, name) => {
    if (!(await page.locator("#files").isVisible())) await page.locator("#btn-files").click();
    await page.locator(".files-list button", {hasText: name}).click();
    await waitShown(page, name);
};

const viewerRequests = [];

// ============================================================== phase A
let app = await launch();
try {
    const shell = await until(() => shellOf(app), 30000, "shell");
    await shell.waitForLoadState("domcontentloaded");
    const proton = await prepareProton(app);
    app.on("window", (p) => {
        if (p.url().startsWith("calyx://viewer/") || true) p.on("request", (r) => viewerRequests.push(r.url()));
    });

    let v1;
    await check("clicking an attachment opens it in a separate viewer window (not Proton's preview)", async () => {
        const before = viewers(app);
        await clickPrimary(proton, "Board report.pdf");
        v1 = await waitNewViewer(app, before);
        await waitShown(v1, "Board report.pdf");
        assert.equal(await proton.evaluate(() => window.protonPreviewOpened), 0);
        assert.match(await v1.locator("#file-meta").textContent(), /^PDF document · \d/);
        assert.equal(await v1.title(), "Board report.pdf — Calyx Viewer");
    });

    await check("attachment chips in the message list open the viewer, Proton's preview stays hidden", async () => {
        const before = viewers(app);
        await proton.locator('[data-testid="attachment-thumbnail"]', {hasText: "Minutes.docx"}).click();
        const v = await waitNewViewer(app, before);
        await waitShown(v, "Minutes.docx");
        const rec = await proton.evaluate(() => window.protonChipPreviews);
        assert.deepEqual(rec, [{name: "Minutes.docx", visibleAtDownload: false}]);
        await until(async () => (await proton.locator('[data-testid="file-preview"]').count()) === 0, 5000, "Proton preview closed");
        assert.equal(await proton.evaluate(() => window.protonRowOpened ?? 0), 0, "the click did not open the message");
        // The viewer's file list holds the message's other chips.
        await switchTo(v, "Budget.xlsx");
        assert.match(await frameText(v), /98765/);
        await v.close();
    });

    await check("PDF renders locally with selectable text, pages, zoom and search", async () => {
        const frame = renderFrame(v1);
        await until(() => frame.evaluate((m) => document.querySelector(".textLayer")?.textContent?.includes(m), marker), 20000, "pdf text layer");
        assert.equal((await v1.locator("#page-count").textContent()).trim(), "/ 2");
        await v1.locator("#btn-next").click();
        await until(async () => (await v1.locator("#page-input").inputValue()) === "2", 5000, "page 2");
        const z0 = await v1.locator("#zoom-label").textContent();
        await v1.locator("#btn-zoom-in").click();
        await until(async () => (await v1.locator("#zoom-label").textContent()) !== z0, 5000, "zoom change");
        await v1.locator("#btn-find").click();
        await v1.locator("#find-input").fill(marker);
        await until(async () => /1 of 1/.test(await v1.locator("#find-count").textContent()), 10000, "find result");
        await v1.screenshot({path: path.join(out, "40-viewer-pdf.png")});
    });

    let v2;
    await check("several attachments can be previewed at the same time", async () => {
        const before = viewers(app);
        await clickPrimary(proton, "Minutes.docx");
        v2 = await waitNewViewer(app, before);
        await waitShown(v2, "Minutes.docx");
        assert.match(await frameText(v2), new RegExp(`${marker} DOCX body`));
        assert.equal(viewers(app).length, 2);
        const r = await report(app);
        assert.equal(r.previews.openViewers, 2);
        assert.ok(r.previews.inMemoryBytes > 0);
        await v2.screenshot({path: path.join(out, "41-viewer-docx.png")});
    });

    const expectations = [
        ["Budget.xlsx", `${marker} XLSX cell`, "42-viewer-xlsx.png"],
        ["Deck.pptx", `${marker} PPTX title`, "43-viewer-pptx.png"],
        ["Figures.csv", `${marker} CSV, quoted`, "44-viewer-csv.png"],
        ["Notes.txt", `${marker} TXT line one`, null],
        ["Archive.zip", "reports/q3.txt", "45-viewer-zip.png"],
        ["Page.html", `${marker} HTML`, null],
    ];
    for (const [name, text, shot] of expectations) {
        await check(`switching within the e-mail's attachments: ${name} renders`, async () => {
            await switchTo(v2, name);
            await until(async () => (await frameText(v2)).includes(text), 15000, `${name} text`);
            if (name === "Budget.xlsx") assert.match(await frameText(v2), /98765/, "cell outside the file's stated sheet size is shown");
            if (shot) await v2.screenshot({path: path.join(out, shot)});
        });
    }

    await check("HTML attachments run no scripts and load nothing remote", async () => {
        const r = await renderFrame(v2).evaluate(() => {
            const f = document.querySelector("iframe.html-doc");
            return {title: f.contentDocument.title, scripts: f.contentDocument.querySelectorAll("script").length, imgs: f.contentDocument.querySelectorAll("img[src]").length, sandbox: f.getAttribute("sandbox")};
        });
        assert.deepEqual(r, {title: "", scripts: 0, imgs: 0, sandbox: "allow-same-origin"});
    });

    await check("images and audio render", async () => {
        await switchTo(v2, "Logo.png");
        assert.equal(await renderFrame(v2).evaluate(() => document.querySelector(".image-stage img")?.naturalWidth), 64);
        await switchTo(v2, "Voice.wav");
        await until(() => renderFrame(v2).evaluate(() => (document.querySelector("audio")?.duration ?? 0) > 0.4), 10000, "audio metadata");
    });

    await check("unsupported files offer Download and Open in another app, with a caches warning", async () => {
        await switchTo(v2, "Data.xyz");
        const card = v2.locator("#overlay .card");
        await card.waitFor();
        assert.equal(await card.locator("button", {hasText: "Download"}).count(), 1);
        assert.equal(await card.locator("button", {hasText: "Open in another app"}).count(), 1);
        assert.match(await card.textContent(), /caches/);
        await v2.screenshot({path: path.join(out, "46-viewer-unsupported.png")});
    });

    await check("programs are never offered for opening", async () => {
        await switchTo(v2, "Setup.exe");
        const card = v2.locator("#overlay .card");
        assert.equal(await card.locator("button", {hasText: "Open in another app"}).count(), 0);
        assert.match(await card.textContent(), /never runs or opens/);
    });

    await check("Download saves exactly one identical copy where the user confirms", async () => {
        await switchTo(v2, "Notes.txt");
        await v2.locator("#btn-download").click();
        const saved = await until(() => fs.existsSync(path.join(saveDir, "Notes.txt")) && path.join(saveDir, "Notes.txt"), 10000, "saved file");
        assert.deepEqual(fs.readFileSync(saved), fixtures.find((f) => f[0] === "Notes.txt")[2]);
        assert.deepEqual(fs.readdirSync(saveDir), ["Notes.txt"]);
    });

    await check("previews use memory only: no temporary files exist while viewing", async () => {
        assert.deepEqual(tempFiles(), []);
    });

    await check("while viewers are open, no attachment content is on disk (UTF-8 or UTF-16)", async () => {
        assert.deepEqual(markerHits(profile), []);
    });

    await check("Open in another app uses a private temporary copy, deleted when the viewer closes", async () => {
        await v2.locator("#btn-external").click();
        await v2.locator("#modal button", {hasText: "Open"}).click();
        const file = await until(() => tempFiles().find((f) => f.endsWith("Notes.txt")), 5000, "temp copy");
        assert.ok(file.startsWith(tempDir));
        await v2.close();
        await until(() => tempFiles().length === 0, 5000, "temp copy removed");
        const r = await report(app);
        assert.equal(r.previews.openViewers, 1);
    });

    await check("closing all viewers releases attachment memory", async () => {
        await v1.close();
        await until(async () => (await report(app)).previews.openViewers === 0, 5000, "viewers released");
        assert.equal((await report(app)).previews.inMemoryBytes, 0);
    });

    await check("opening and closing previews does not accumulate disk usage", async () => {
        await sleep(1500);
        const beforeFiles = fileSizes(profile);
        const before = dirSize(profile);
        for (let i = 0; i < 5; i++) {
            const b = viewers(app);
            await clickPrimary(proton, "Large log.txt");
            const v = await waitNewViewer(app, b);
            await waitShown(v, "Large log.txt");
            await v.close();
            await until(async () => (await report(app)).previews.openViewers === 0, 5000, "released");
        }
        await sleep(1500);
        // Chromium may page large in-page blobs to blob_storage while they exist. Calyx
        // releases Proton's blob right after copying it; the pieces disappear once the
        // page's memory is collected. Record how much was paged and how long it lasted,
        // and require that it does not stay (the requirement: no cumulative disk use).
        const pagedBytes = () => Object.entries(fileSizes(profile)).filter(([f]) => /blob_storage/.test(f)).reduce((t, [, s]) => t + s, 0);
        const transientPaged = pagedBytes();
        const waitStart = Date.now();
        while (pagedBytes() > 0 && Date.now() - waitStart < 120_000) await sleep(1000);
        const pagedClearedAfterMs = transientPaged > 0 ? Date.now() - waitStart : 0;
        if (transientPaged > 0) console.log(`       note: ${transientPaged} bytes were paged to blob_storage; cleared after ${pagedClearedAfterMs} ms`);
        const after = dirSize(profile);
        const growth = after - before;
        const afterFiles = fileSizes(profile);
        const changed = Object.entries(afterFiles)
            .map(([f, size]) => [f, size - (beforeFiles[f] ?? 0)])
            .filter(([, d]) => d !== 0)
            .sort((x, y) => y[1] - x[1])
            .slice(0, 25);
        fs.writeFileSync(path.join(out, "viewer-disk-growth.json"), JSON.stringify({before, after, growth, attachmentBytes: big[2].length, cycles: 5, transientPaged, pagedClearedAfterMs, changed}, null, 2));
        if (growth >= 1024 * 1024) console.log("       grew:", JSON.stringify(changed.slice(0, 8)));
        assert.ok(growth < 1024 * 1024, `profile grew by ${growth} bytes after 5 × ${big[2].length}-byte previews`);
        const paged = Object.keys(fileSizes(profile)).filter((f) => /blob_storage/.test(f));
        assert.deepEqual(paged, [], "decrypted attachment blobs must not remain paged to disk (waited 120 s)");
        assert.deepEqual(markerHits(profile), []);
    });

    await check("with click-to-preview off, Proton's own preview opens instead", async () => {
        await shell.evaluate(() => window.calyx.invoke("prefs:set", {attachments: {openOnClick: false}}));
        await sleep(500);
        const before = viewers(app).length;
        await clickPrimary(proton, "Notes.txt");
        await sleep(2000);
        assert.equal(await proton.evaluate(() => window.protonPreviewOpened), 1);
        assert.equal(viewers(app).length, before);
        await shell.evaluate(() => window.calyx.invoke("prefs:set", {attachments: {openOnClick: true}}));
    });

    await check("Proton's Download button still saves directly (no viewer)", async () => {
        const before = viewers(app).length;
        await proton.locator('[data-testid="attachment-item:Figures.csv--secondary-action"]').click();
        const saved = await until(() => fs.existsSync(path.join(saveDir, "Figures.csv")) && path.join(saveDir, "Figures.csv"), 10000, "saved csv");
        assert.deepEqual(fs.readFileSync(saved), fixtures.find((f) => f[0] === "Figures.csv")[2]);
        assert.equal(viewers(app).length, before);
    });

    await check("attachments in a message window open the viewer; with the setting on Download they are saved", async () => {
        // Open a message window the way a double-click does (synthetic list row; signed out, so the window is then pointed at a static page).
        await proton.evaluate(() => {
            history.pushState(null, "", "/u/0/inbox");
            const row = document.createElement("div");
            row.dataset.shortcutTarget = "item-container";
            row.dataset.elementId = "synthMSGWINDOW01";
            row.textContent = "Synthetic message";
            row.style.padding = "8px";
            document.body.prepend(row);
        });
        await sleep(800);
        // Signed out, Proton would leave the message URL (and Calyx then closes the window), so load the static page instead.
        await app.evaluate(({app: a}) => {
            a.once("browser-window-created", (_e, w) => {
                const load = w.loadURL.bind(w);
                w.loadURL = () => load("https://mail.proton.me/robots.txt");
            });
        });
        const known = app.windows();
        await proton.dblclick('[data-element-id="synthMSGWINDOW01"]');
        const reader = await until(() => app.windows().find((p) => !known.includes(p) && !p.url().startsWith("calyx://")), 15000, "message window");
        await reader.waitForLoadState("load");
        await injectAttachments(reader);
        await sleep(500);

        const before = viewers(app);
        await clickPrimary(reader, "Notes.txt");
        const v = await waitNewViewer(app, before);
        await waitShown(v, "Notes.txt");
        assert.equal(await reader.evaluate(() => window.protonPreviewOpened), 0);
        // Switching to another attachment of the same message works from the message window too.
        await switchTo(v, "Figures.csv");
        await v.close();

        await shell.evaluate(() => window.calyx.invoke("prefs:set", {attachments: {messageWindows: "download"}}));
        await sleep(500);
        const n = viewers(app).length;
        await clickPrimary(reader, "Notes.txt");
        await reader.locator('[data-testid="attachment-item:Notes.txt--secondary-action"]').click();
        const saved = await until(() => fs.existsSync(path.join(saveDir, "Notes.txt")) && path.join(saveDir, "Notes.txt"), 10000, "saved from message window");
        assert.deepEqual(fs.readFileSync(saved), fixtures.find((f) => f[0] === "Notes.txt")[2]);
        assert.equal(await reader.evaluate(() => window.protonPreviewOpened), 1, "the click went to Proton");
        assert.equal(viewers(app).length, n);
        await shell.evaluate(() => window.calyx.invoke("prefs:set", {attachments: {messageWindows: "viewer"}}));
        await app.evaluate(({BrowserWindow}) => {
            for (const w of BrowserWindow.getAllWindows()) if (w.getTitle() === "Calyx — Message") w.close();
        });
    });

    await check("viewer windows make no network requests", async () => {
        const foreign = viewerRequests.filter((u) => !/^(calyx:\/\/(viewer|render)\/|blob:|data:|https:\/\/mail\.proton\.me\/|https:\/\/account\.proton\.me\/)/.test(u));
        assert.deepEqual(foreign, []);
        const viewerOnly = viewerRequests.filter((u) => /^https?:/.test(u) && !/proton\.me/.test(u));
        assert.deepEqual(viewerOnly, []);
    });

    await check("normal shutdown deletes every temporary preview file", async () => {
        const b = viewers(app);
        await clickPrimary(proton, "Notes.txt");
        const v = await waitNewViewer(app, b);
        await waitShown(v, "Notes.txt");
        await v.locator("#btn-external").click();
        await v.locator("#modal button", {hasText: "Open"}).click();
        await until(() => tempFiles().length === 1, 5000, "temp copy");
        await app.close();
        app = null;
        assert.equal(fs.existsSync(tempDir), false);
    });
} finally {
    if (app) await app.close().catch(() => undefined);
}

// ============================================================== phase B: temp-file fallback and forced termination
app = await launch({CALYX_TEST_FORCE_DISK_CAPTURE: "1"});
try {
    await until(() => shellOf(app), 30000, "shell");
    const proton = await prepareProton(app);
    await check("when in-memory capture is unavailable, the temporary-file fallback works and leaves nothing behind", async () => {
        const b = viewers(app);
        await clickPrimary(proton, "Notes.txt");
        const v = await waitNewViewer(app, b);
        await waitShown(v, "Notes.txt");
        assert.match(await frameText(v), new RegExp(`${marker} TXT line one`));
        assert.deepEqual(tempFiles(), []);
        await v.locator("#btn-external").click();
        await v.locator("#modal button", {hasText: "Open"}).click();
        await until(() => tempFiles().length === 1, 5000, "temp copy");
    });
    await check("after a forced termination, leftover temporary files are removed at the next start", async () => {
        // Hard kill of the whole process tree (no shutdown handlers run).
        const {execFileSync} = await import("node:child_process");
        if (process.platform === "win32") execFileSync("taskkill", ["/F", "/T", "/PID", String(app.process().pid)], {stdio: "ignore"});
        else app.process().kill("SIGKILL");
        await sleep(3000);
        app = null;
        assert.equal(tempFiles().length, 1, "temp file should survive the kill");
        app = await launch();
        await until(() => shellOf(app), 30000, "shell");
        await sleep(1500);
        assert.equal(fs.existsSync(tempDir), false);
    });
} finally {
    // Electron occasionally hangs on shutdown on macOS CI: give it 15 s, then end it.
    if (app) {
        const proc = app.process();
        const closed = await Promise.race([app.close().then(() => true, () => true), sleep(15000).then(() => false)]);
        if (!closed) {
            console.log("note: the app did not close within 15 s; ended it");
            try {
                proc.kill("SIGKILL");
            } catch {
                /* already gone */
            }
            await sleep(2000);
        }
    }
}

await check("no attachment content anywhere in the profile after all runs", async () => {
    assert.deepEqual(markerHits(profile), []);
});

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} viewer checks passed`);
fs.writeFileSync(path.join(out, "viewer-results.json"), JSON.stringify(results, null, 2));
for (const d of [profile, saveDir]) {
    try {
        fs.rmSync(d, {recursive: true, force: true, maxRetries: 5, retryDelay: 500});
    } catch (e) {
        console.log(`note: could not remove ${d}: ${e.message}`);
    }
}
process.exit(failed.length ? 1 : 0);
