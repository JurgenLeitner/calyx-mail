// End-to-end tests of the mailbox additions with synthetic markup only.
//
// The Proton view loads a static page on mail.proton.me (robots.txt, no sign-in,
// no mailbox) into which the test injects markup shaped like Proton's top bar,
// folder sidebar, message list (dates, message IDs) and resizable list column.
// Nothing here touches a real mailbox.
//
// Covers: settings gear and upgrade button hidden, Labels/Folders order, actual
// dates (and back to Proton style), the wider separator (beyond Proton's 360 px
// minimum, saved, reset), double-click opening a message window with a URL built
// from the synthetic message ID, and the Settings page opening on Appearance.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {_electron as electron} from "playwright-core";

const root = path.resolve(import.meta.dirname, "..", "..");
const profile = path.join(root, "test", ".profiles", `mailbox-${Date.now()}`);
const out = path.join(root, "test", ".artifacts");
fs.mkdirSync(out, {recursive: true});
const mac = process.platform === "darwin";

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

// Proton's full date (date-fns "PPPPp", en-US), e.g. "Wednesday, December 16th, 2026 at 10:42 AM".
const ordinal = (n) => (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th");
const protonFull = (d) => {
    const wd = d.toLocaleDateString("en-US", {weekday: "long"});
    const mo = d.toLocaleDateString("en-US", {month: "long"});
    const time = d.toLocaleTimeString("en-US", {hour: "numeric", minute: "2-digit"});
    return `${wd}, ${mo} ${d.getDate()}${ordinal(d.getDate())}, ${d.getFullYear()} at ${time}`;
};
const daysAgo = (n) => {
    const d = new Date();
    d.setHours(10, 42, 0, 0);
    d.setDate(d.getDate() - n);
    return d;
};
const rows = [
    {id: "synthTODAY000001", label: "10:42 AM", date: daysAgo(0)},
    {id: "synthYESTERDAY01", label: "Yesterday", date: daysAgo(1)},
    {id: "synthWEEKDAY0001", label: daysAgo(3).toLocaleDateString("en-US", {weekday: "long"}), date: daysAgo(3)},
    {id: "synthLASTYEAR001", label: "Dec 2, 2024", date: new Date(2024, 11, 2, 9, 5)},
].map((r) => ({...r, full: protonFull(r.date), iso: r.date.toISOString()}));

const prepare = async (proton) => {
    await proton.goto("https://mail.proton.me/robots.txt");
    await proton.evaluate((rows) => {
        history.pushState(null, "", "/u/0/inbox");
        window.protonResizeStarted = 0;
        const items = rows
            .map(
                (r) =>
                    `<div class="item-container" data-shortcut-target="item-container" data-element-id="${r.id}" style="padding:8px;border-bottom:1px solid #ccc">
                        <span class="subject">Synthetic message ${r.id}</span>
                        <time data-testid="item-date-simple" datetime="${r.full}" style="float:right">${r.label}</time>
                    </div>`,
            )
            .join("");
        document.body.innerHTML = `
            <header class="header" style="display:flex;justify-content:flex-end;height:48px">
              <ul class="topnav-list" style="display:flex;gap:8px;list-style:none">
                <li class="topnav-listItem" id="t-upsell"><button data-testid="cta:upgrade-plan">Get more storage</button></li>
                <li class="topnav-listItem" id="t-gear"><button data-testid="settings-drawer-app-button:settings-icon">Settings</button></li>
                <li class="topnav-listItem" id="t-user"><button>Synthetic user</button></li>
              </ul>
            </header>
            <div style="display:flex;height:560px">
              <aside class="sidebar" style="width:220px">
                <ul id="nav" style="list-style:none;padding:0">
                  <div id="n-inbox"><li><a data-testid="navigation-link:inbox">Inbox</a></li></div>
                  <div id="n-starred"><li><a data-testid="navigation-link:starred">Starred</a></li></div>
                  <div id="n-archive"><li><a data-testid="navigation-link:archive">Archive</a></li></div>
                  <li id="n-more"><button>More</button></li>
                  <li id="n-fh"><div><button data-shortcut-target="toggle-folders">Folders</button></div></li>
                  <li id="n-f1"><a>Work</a></li>
                  <li id="n-lh"><div><button data-shortcut-target="toggle-labels">Labels</button></div></li>
                  <li id="n-l1"><a>Important</a></li>
                </ul>
              </aside>
              <div id="host" style="display:flex;flex:1;min-width:0">
                <div data-testid="resizable-wrapper" id="wrap" style="width:360px;position:relative;flex-shrink:0">
                  <div class="enhanced-list-container">${items}</div>
                  <div class="resize-area-container" style="position:absolute;right:0;top:0;height:100%">
                    <button class="resize-area-button" style="width:10px;height:100%;cursor:col-resize">|</button>
                  </div>
                </div>
                <section id="reading" style="flex:1;min-width:0;background:#eee">Reading pane</section>
              </div>
            </div>`;
        // Proton's own resize handler (must not run while Calyx handles the separator).
        document.querySelector(".resize-area-button").addEventListener("mousedown", () => (window.protonResizeStarted += 1));
    }, rows);
};

const main = async () => {
    const app = await electron.launch({
        args: ["."],
        cwd: root,
        env: {...process.env, CALYX_TEST_PROFILE: profile, CALYX_TEST_NO_EXTERNAL: "1"},
        timeout: 60_000,
    });
    // Record the first URL each new window loads (before Proton redirects a signed-out session).
    await app.evaluate(({app: a}) => {
        globalThis.__calyxNewWindows = [];
        a.on("browser-window-created", (_e, w) => {
            w.webContents.once("did-start-navigation", (...args) => {
                const first = args[0];
                if (w.getTitle() === "Calyx — Message") globalThis.__calyxNewWindows.push({url: typeof first?.url === "string" ? first.url : args[1], title: w.getTitle()});
            });
        });
    });
    const shell = await app.firstWindow();
    const proton = await until(() => app.windows().find((p) => /proton\.me/.test(p.url())), 30000, "Proton view");
    await prepare(proton);
    await sleep(800);

    const display = (sel) => proton.evaluate((s) => getComputedStyle(document.querySelector(s)).display, sel);
    const order = (sel) => proton.evaluate((s) => Number(getComputedStyle(document.querySelector(s)).order), sel);

    await check("Proton's settings gear is hidden (all platforms)", async () => {
        assert.equal(await display("#t-gear"), "none");
        assert.notEqual(await display("#t-user"), "none");
        const pad = await proton.evaluate(() => getComputedStyle(document.querySelector("#t-gear").parentElement).paddingRight);
        assert.equal(pad, "16px", "top bar keeps right-hand spacing without the gear");
    });

    if (mac) {
        await check("macOS: upgrade button, sidebar order and separator keep Proton's behaviour", async () => {
            assert.notEqual(await display("#t-upsell"), "none");
            assert.equal(await order("#n-l1"), 0);
            assert.equal(await proton.evaluate(() => document.getElementById("wrap").hasAttribute("data-calyx-width")), false);
        });
    } else {
        await check("upgrade button is hidden", async () => assert.equal(await display("#t-upsell"), "none"));

        await check("sidebar shows Starred, then Labels, then Folders, then the rest", async () => {
            const o = {};
            for (const id of ["n-inbox", "n-starred", "n-lh", "n-l1", "n-fh", "n-f1", "n-archive", "n-more"]) o[id] = await order(`#${id}`);
            assert.ok(o["n-inbox"] === 0 && o["n-starred"] === 0, JSON.stringify(o));
            assert.ok(o["n-lh"] === 1 && o["n-l1"] === 1, JSON.stringify(o));
            assert.ok(o["n-fh"] === 2 && o["n-f1"] === 2, JSON.stringify(o));
            assert.ok(o["n-archive"] === 3 && o["n-more"] === 3, JSON.stringify(o));
            const tops = await proton.evaluate(() => ["n-starred", "n-lh", "n-fh", "n-archive"].map((id) => document.getElementById(id).getBoundingClientRect().top));
            assert.deepEqual([...tops].sort((a, b) => a - b), tops, "visual order");
        });
    }

        await check("list shows actual dates instead of Yesterday / weekdays", async () => {
            const got = await until(
                () =>
                    proton.evaluate(() =>
                        Array.from(document.querySelectorAll("time[data-testid='item-date-simple']")).map((t) => ({
                            attr: t.getAttribute("data-calyx-date"),
                            shown: getComputedStyle(t, "::after").content,
                        })),
                    ),
                8000,
                "dates",
            );
            const expected = await proton.evaluate(
                (isos) =>
                    isos.map((iso, i) => {
                        if (i === 0) return null;
                        const d = new Date(iso);
                        const opts = d.getFullYear() === new Date().getFullYear() ? {day: "numeric", month: "short"} : {day: "numeric", month: "short", year: "numeric"};
                        return new Intl.DateTimeFormat(undefined, opts).format(d);
                    }),
                rows.map((r) => r.iso),
            );
            assert.equal(got[0].attr, null, "today keeps Proton's time");
            for (let i = 1; i < rows.length; i++) {
                assert.equal(got[i].attr, expected[i], `row ${i}`);
                assert.equal(got[i].shown, JSON.stringify(expected[i]), `row ${i} displayed`);
            }
            assert.match(expected[3], /2024/);
            await proton.screenshot({path: path.join(out, "50-mailbox-synthetic.png")});
        });

        await check("dates go back to Proton style when switched off", async () => {
            await shell.evaluate(() => window.calyx.invoke("prefs:set", {layout: {listDates: "proton"}}));
            await until(() => proton.evaluate(() => document.querySelectorAll("[data-calyx-date]").length === 0), 5000, "attributes removed");
            await shell.evaluate(() => window.calyx.invoke("prefs:set", {layout: {listDates: "actual"}}));
            await until(() => proton.evaluate(() => document.querySelectorAll("[data-calyx-date]").length === 3), 5000, "attributes back");
        });

    if (!mac) {
        await check("separator drags below Proton's 360 px minimum, is saved and resets", async () => {
            const box = await proton.locator(".resize-area-button").boundingBox();
            const x = box.x + box.width / 2;
            const y = box.y + 100;
            await proton.mouse.move(x, y);
            await proton.mouse.down();
            await proton.mouse.move(x - 60, y, {steps: 4});
            await proton.mouse.move(x - 110, y, {steps: 4});
            await proton.mouse.up();
            const w = await proton.evaluate(() => document.getElementById("wrap").getBoundingClientRect().width);
            assert.ok(w < 300 && w >= 240, `list width ${w}`);
            assert.equal(await proton.evaluate(() => window.protonResizeStarted), 0, "Proton's own handler did not run");
            const ratio = await until(async () => (await shell.evaluate(() => window.calyx.invoke("prefs:get"))).layout.listRatio, 5000, "ratio saved");
            assert.ok(ratio > 0.1 && ratio < 0.5, `ratio ${ratio}`);

            // Wider than Proton's 50 % limit (let the first drag settle).
            await sleep(300);
            const box2 = await proton.locator(".resize-area-button").boundingBox();
            await proton.mouse.move(box2.x + 5, y);
            await proton.mouse.down();
            await proton.mouse.move(box2.x + 5 + 500, y, {steps: 6});
            await proton.mouse.up();
            const {w2, host} = await proton.evaluate(() => ({w2: document.getElementById("wrap").getBoundingClientRect().width, host: document.getElementById("host").getBoundingClientRect().width}));
            assert.ok(w2 / host > 0.5, `ratio ${w2 / host}`);
            assert.ok(host - w2 >= 319, `reading pane keeps at least 320 px (${host - w2})`);

            // Re-rendered list (as after a reload) gets the saved width again.
            await prepare(proton);
            await until(() => proton.evaluate(() => document.getElementById("wrap").hasAttribute("data-calyx-width")), 5000, "width restored");

            await proton.dblclick(".resize-area-button");
            await until(async () => (await shell.evaluate(() => window.calyx.invoke("prefs:get"))).layout.listRatio === null, 5000, "ratio reset");
            assert.equal(Math.round(await proton.evaluate(() => document.getElementById("wrap").getBoundingClientRect().width)), 360);
        });
    }

        await check("double-clicking a message opens it in its own window", async () => {
            const before = app.windows().length;
            await proton.dblclick('[data-element-id="synthYESTERDAY01"] .subject');
            const opened = await until(() => app.evaluate(() => globalThis.__calyxNewWindows.slice()).then((l) => (l.length ? l : null)), 8000, "new window");
            assert.equal(opened[0].url, "https://mail.proton.me/u/0/inbox/synthYESTERDAY01");
            assert.equal(opened[0].title, "Calyx — Message");
            await until(() => app.windows().length > before, 8000, "window listed");
            // A second double-click on the same message focuses the window instead of opening another.
            await proton.dblclick('[data-element-id="synthYESTERDAY01"] .subject');
            await sleep(800);
            assert.equal((await app.evaluate(() => globalThis.__calyxNewWindows.length)), 1);
            await app.evaluate(({BrowserWindow}) => {
                for (const w of BrowserWindow.getAllWindows()) if (w.getTitle() === "Calyx — Message") w.close();
            });
        });

        await check("double-click does nothing when switched off", async () => {
            await shell.evaluate(() => window.calyx.invoke("prefs:set", {layout: {doubleClickWindow: false}}));
            await sleep(400);
            await proton.dblclick('[data-element-id="synthWEEKDAY0001"] .subject');
            await sleep(1000);
            assert.equal((await app.evaluate(() => globalThis.__calyxNewWindows.length)), 1);
            await shell.evaluate(() => window.calyx.invoke("prefs:set", {layout: {doubleClickWindow: true}}));
        });

    await check("Settings opens on Appearance even after visiting About", async () => {
        await shell.evaluate(() => window.calyx.invoke("app:action", "open-settings"));
        await shell.locator(".nav-item", {hasText: "About"}).click();
        await shell.evaluate(() => window.calyx.invoke("app:action", "close-settings"));
        await sleep(300);
        await shell.evaluate(() => window.calyx.invoke("app:action", "open-settings"));
        await until(() => shell.locator("h1", {hasText: "Appearance"}).isVisible(), 5000, "Appearance page");
        await shell.locator(".nav-item", {hasText: "Mailbox layout"}).click();
        await sleep(400);
        await shell.getByText("Proton Mail settings", {exact: true}).scrollIntoViewIfNeeded();
        await sleep(200);
        await shell.screenshot({path: path.join(out, "51-settings-mailbox-extras.png")});
        const text = await shell.locator("#settings").innerText();
        assert.match(text, /Proton Mail settings/);
        assert.match(text, /Mailbox extras/i);
        assert.match(text, /Dates in the message list/);
        assert.match(text, /Open messages in a window/);
        if (mac) assert.doesNotMatch(text, /Labels before folders|Wider column separator|Hide upgrade offers/);
        else assert.match(text, /Labels before folders/);
        await shell.evaluate(() => window.calyx.invoke("app:action", "close-settings"));
    });

    await app.close();
    fs.writeFileSync(path.join(out, "mailbox-results.json"), JSON.stringify(results, null, 2));
    const failed = results.filter((r) => !r.ok);
    console.log(`${results.length - failed.length}/${results.length} mailbox checks passed`);
    try {
        fs.rmSync(profile, {recursive: true, force: true});
    } catch {
        /* locked */
    }
    process.exit(failed.length ? 1 : 0);
};

main().catch((e) => {
    console.error(e);
    process.exit(1);
});
