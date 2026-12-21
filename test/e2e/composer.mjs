// End-to-end tests of "pasted text uses my font and size", with a real Rooster editor.
//
// The Proton view loads a static page on mail.proton.me (robots.txt, no sign-in,
// no mailbox). The test builds a composer shaped like Proton's (an iframe with
// data-testid="rooster-iframe" holding #rooster-editor) running the open-source
// Rooster editor Proton uses (roosterjs, a dev dependency, injected from disk),
// puts synthetic content on the system clipboard and pastes with the keyboard.
// Nothing here touches a real mailbox.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {_electron as electron} from "playwright-core";

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, "..", "..");
const profile = path.join(root, "test", ".profiles", `composer-${Date.now()}`);
const out = path.join(root, "test", ".artifacts");
fs.mkdirSync(out, {recursive: true});
const rooster = fs.readFileSync(require.resolve("roosterjs/dist/rooster.js"), "utf8");
const pasteKey = process.platform === "darwin" ? "Meta+V" : "Control+V";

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
const until = async (fn, ms = 15000, what = "condition") => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
        try {
            const v = await fn();
            if (v) return v;
        } catch {
            /* retry */
        }
        await sleep(150);
    }
    throw new Error(`timed out waiting for ${what}`);
};

// Synthetic clipboard content: what a word processor or web page puts there.
const WORD_HTML = `<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><style>p.MsoNormal{font-family:"Times New Roman";font-size:30pt}</style></head><body>
<p class="MsoNormal" style="font-family:'Times New Roman';font-size:30pt;color:#c00000">Quarterly <b>results</b> are in.</p>
<ul><li style="font-size:22px"><font face="Courier New" size="6">First point</font></li><li>Second <a href="https://example.com/report">point</a></li></ul>
</body></html>`;
const WORD_TEXT = "Quarterly results are in.\n- First point\n- Second point";

const app = await electron.launch({
    args: ["."],
    cwd: root,
    env: {...process.env, CALYX_TEST_PROFILE: profile, CALYX_TEST_NO_EXTERNAL: "1"},
    timeout: 60_000,
});

try {
    const shell = await until(() => app.windows().find((p) => p.url().startsWith("calyx://app/")), 30000, "shell");
    await shell.waitForLoadState("domcontentloaded");
    const proton = await until(() => app.windows().find((p) => /proton\.me/.test(p.url())), 30000, "Proton view");
    const setPrefs = async (composer) => {
        await shell.evaluate((c) => window.calyx.invoke("prefs:set", {composer: c}), composer);
        await sleep(300);
    };

    /** A fresh composer: the frame first, the editor written into it a moment later (as Proton does). */
    const openComposer = async () => {
        await proton.goto("https://mail.proton.me/robots.txt");
        await proton.waitForLoadState("load");
        await proton.evaluate(rooster);
        await proton.evaluate(async () => {
            document.body.replaceChildren();
            const frame = document.createElement("iframe");
            frame.dataset.testid = "rooster-iframe";
            frame.style.cssText = "width: 800px; height: 400px; border: 1px solid #ccc";
            document.body.append(frame);
            await new Promise((r) => setTimeout(r, 400));
            const d = frame.contentDocument;
            d.open();
            d.write("<!doctype html><html><body style='margin:8px;font:13px Arial'><div id='proton-editor-container'><div id='rooster-editor' style='min-height:300px;outline:none'></div></div></body></html>");
            d.close();
            const div = d.getElementById("rooster-editor");
            window.__editor = new window.roosterjs.Editor(div, {plugins: [new window.roosterjs.PastePlugin()]});
        });
        // Wait until Calyx has hooked the composer (it retries while the editor is being written).
        await sleep(1500);
    };
    const editorFrame = () => proton.frames().find((f) => f !== proton.mainFrame() && f.parentFrame() === proton.mainFrame());
    const paste = async ({html, text}) => {
        // Electron 45's clipboard takes ClipboardItems, as in browsers.
        await app.evaluate(async ({clipboard, ClipboardItem}, c) => {
            const item = {"text/plain": c.text};
            if (c.html) item["text/html"] = c.html;
            await clipboard.write([new ClipboardItem(item)]);
        }, {html, text});
        await editorFrame().locator("#rooster-editor").click();
        await proton.keyboard.press(pasteKey);
        await sleep(600);
    };
    /** Each piece of pasted text with its computed font and size, plus bold/list/link presence. */
    const inspect = () =>
        editorFrame().evaluate(() => {
            const ed = document.getElementById("rooster-editor");
            const walker = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
            const runs = [];
            while (walker.nextNode()) {
                const n = walker.currentNode;
                if (!n.textContent.trim()) continue;
                const cs = getComputedStyle(n.parentElement);
                runs.push({text: n.textContent.trim(), font: cs.fontFamily, size: cs.fontSize, weight: cs.fontWeight});
            }
            return {runs, bold: !!ed.querySelector("b, strong, [style*='font-weight']"), list: !!ed.querySelector("li"), link: ed.querySelector("a")?.getAttribute("href") ?? null, text: ed.innerText};
        });

    await check("by default pasted text takes Helvetica 14 px, keeping bold, lists and links", async () => {
        const prefs = await shell.evaluate(() => window.calyx.invoke("prefs:get"));
        assert.deepEqual(prefs.composer, {paste: "font", pasteFont: "helvetica", pasteSize: 14});
        await openComposer();
        await paste({html: WORD_HTML, text: WORD_TEXT});
        const r = await inspect();
        assert.ok(r.runs.length >= 4, `pasted: ${JSON.stringify(r.runs)}`);
        for (const run of r.runs) {
            assert.equal(run.size, "14px", `${run.text}: ${run.size}`);
            assert.match(run.font, /^Helvetica/, `${run.text}: ${run.font}`);
        }
        assert.ok(r.bold, "bold kept");
        assert.ok(r.list, "list kept");
        assert.equal(r.link, "https://example.com/report");
        assert.match(r.text, /Quarterly results are in\./);
        await proton.screenshot({path: path.join(out, "70-composer-paste-font.png")});
    });

    await check("plain text from a text editor also takes the chosen font", async () => {
        await setPrefs({pasteFont: "georgia", pasteSize: 18});
        await openComposer();
        await paste({html: "", text: "Line one\n\nLine three"});
        const r = await inspect();
        assert.deepEqual(r.runs.map((x) => x.text), ["Line one", "Line three"]);
        for (const run of r.runs) assert.deepEqual([run.font.split(",")[0], run.size], ["Georgia", "18px"]);
        assert.match(r.text, /Line one\n\n+Line three/);
    });

    await check("Plain text mode drops bold, lists and links but uses the font", async () => {
        await setPrefs({paste: "plain", pasteFont: "verdana", pasteSize: 12});
        await openComposer();
        await paste({html: WORD_HTML, text: WORD_TEXT});
        const r = await inspect();
        assert.equal(r.bold, false);
        assert.equal(r.list, false);
        assert.equal(r.link, null);
        for (const run of r.runs) assert.deepEqual([run.font.split(",")[0], run.size], ["Verdana", "12px"]);
    });

    await check("As copied leaves the pasted formatting alone", async () => {
        await setPrefs({paste: "original"});
        await openComposer();
        await paste({html: WORD_HTML, text: WORD_TEXT});
        const r = await inspect();
        const first = r.runs.find((x) => x.text.startsWith("Quarterly"));
        assert.ok(first && first.size !== "12px" && !/^Verdana/.test(first.font), `as copied: ${JSON.stringify(first)}`);
    });

    await check("changing the setting applies to a composer that is already open", async () => {
        await setPrefs({paste: "original"});
        await openComposer();
        await setPrefs({paste: "font", pasteFont: "helvetica", pasteSize: 16});
        await paste({html: WORD_HTML, text: WORD_TEXT});
        const r = await inspect();
        for (const run of r.runs) assert.deepEqual([run.font.split(",")[0], run.size], ["Helvetica", "16px"]);
        await setPrefs({paste: "font", pasteFont: "helvetica", pasteSize: 14});
    });

    await check("pasting a picture is left to Proton", async () => {
        await openComposer();
        // Copy a picture the way "Copy picture" in the right-click menu does.
        const box = await proton.evaluate(async () => {
            const img = document.createElement("img");
            img.src = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR42mP8z8Dwn4GBgYGJgYGBAQAeBgMBnL7lJwAAAABJRU5ErkJggg==";
            img.style.cssText = "width: 40px; height: 40px; display: block";
            document.body.prepend(img);
            await img.decode();
            const r = img.getBoundingClientRect();
            return {x: Math.round(r.x + 20), y: Math.round(r.y + 20)};
        });
        await app.evaluate(({webContents}, b) => {
            const wc = webContents.getAllWebContents().find((w) => w.getURL().includes("mail.proton.me/robots.txt"));
            wc.copyImageAt(b.x, b.y);
        }, box);
        await sleep(500);
        const types = await app.evaluate(async ({clipboard}) => (await clipboard.read()).flatMap((i) => i.types));
        assert.ok(types.some((t) => t.startsWith("image/")), `a picture is on the clipboard: ${types}`);
        await proton.evaluate(() => {
            window.__calyxSawReplay = 0;
            const d = document.querySelector("iframe").contentDocument;
            d.addEventListener("paste", (e) => {
                if (!e.isTrusted) window.__calyxSawReplay += 1;
                else window.__calyxTypes = [...e.clipboardData.items].map((i) => i.kind + ":" + i.type).join(", ");
            }, true);
        });
        await editorFrame().locator("#rooster-editor").click();
        await proton.keyboard.press(pasteKey);
        await sleep(600);
        assert.equal(await proton.evaluate(() => window.__calyxSawReplay), 0, `Calyx did not rewrite a picture paste (${await proton.evaluate(() => window.__calyxTypes)})`);
    });

    await check("Settings → Mailbox layout → Writing offers the mode, font and size", async () => {
        await shell.evaluate(() => window.calyx.invoke("app:action", "open-settings"));
        await sleep(600);
        await shell.locator(".nav-item", {hasText: "Mailbox layout"}).click();
        await sleep(500);
        const font = shell.locator('select[data-key="paste-font"]');
        await font.scrollIntoViewIfNeeded();
        assert.equal(await font.inputValue(), "helvetica");
        assert.equal(await shell.locator('select[data-key="paste-size"]').inputValue(), "14");
        await shell.screenshot({path: path.join(out, "71-settings-writing.png")});
        await font.selectOption("georgia");
        await shell.locator('select[data-key="paste-size"]').selectOption("16");
        await sleep(300);
        assert.deepEqual(await shell.evaluate(() => window.calyx.invoke("prefs:get").then((p) => p.composer)), {paste: "font", pasteFont: "georgia", pasteSize: 16});
        await shell.locator('[data-key="paste:original"]').click();
        await sleep(400);
        assert.equal(await shell.locator('select[data-key="paste-font"]').isDisabled(), true, "font is greyed out for As copied");
    });
} finally {
    await app.close().catch(() => undefined);
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} composer checks passed`);
fs.writeFileSync(path.join(out, "composer-results.json"), JSON.stringify(results, null, 2));
process.exit(failed.length ? 1 : 0);
