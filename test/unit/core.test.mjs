// Unit tests for pure logic (run against the compiled output in dist/).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {test} from "node:test";

const require = createRequire(import.meta.url);
const dist = path.resolve(import.meta.dirname, "..", "..", "dist");
const prefs = require(path.join(dist, "shared", "prefs.js"));
const themes = require(path.join(dist, "shared", "themes.js"));
const css = require(path.join(dist, "shared", "proton-css.js"));
const title = require(path.join(dist, "shared", "title.js"));
const network = require(path.join(dist, "main", "network.js"));
const storage = require(path.join(dist, "main", "storage.js"));
const logger = require(path.join(dist, "main", "logger.js"));
const ipc = require(path.join(dist, "shared", "ipc.js"));

test("prefs: defaults survive sanitising garbage", () => {
    const d = prefs.defaultPrefs();
    assert.deepEqual(prefs.sanitizePrefs(null), d);
    assert.deepEqual(prefs.sanitizePrefs({appearance: "x", storage: [1, 2]}), d);
});

test("prefs: rejects hostile values (CSS injection, bad paths, prototype pollution)", () => {
    const p = prefs.sanitizePrefs({
        appearance: {accent: "red; } body { display:none", uiScale: 99, theme: "evil", density: "huge"},
        downloads: {folder: "relative/path", mode: "folder"},
        storage: {allowanceMB: 1},
    });
    assert.equal(p.appearance.accent, null);
    assert.equal(p.appearance.uiScale, 1.5);
    assert.equal(p.appearance.theme, "system");
    assert.equal(p.appearance.density, "comfortable");
    assert.equal(p.downloads.folder, "");
    assert.equal(p.storage.allowanceMB, prefs.MIN_ALLOWANCE_MB);
    const merged = prefs.mergePrefs(prefs.defaultPrefs(), JSON.parse('{"__proto__": {"polluted": true}, "appearance": {"accent": "#AABBCC"}}'));
    assert.equal({}.polluted, undefined);
    assert.equal(merged.appearance.accent, "#aabbcc");
    assert.equal(prefs.mergePrefs(prefs.defaultPrefs(), {appearance: {accent: "preset:Teal"}}).appearance.accent, "preset:Teal");
    assert.equal(prefs.mergePrefs(prefs.defaultPrefs(), {appearance: {accent: "preset:Nope"}}).appearance.accent, null);
});

test("prefs: storage allowance presets and cache budget", () => {
    assert.deepEqual([...prefs.STORAGE_ALLOWANCE_PRESETS_MB], [100, 250, 500, 1024]);
    assert.equal(prefs.httpCacheBudgetMB(100), 35);
    assert.equal(prefs.httpCacheBudgetMB(50), 18);
    assert.equal(prefs.httpCacheBudgetMB(20480), 256);
});

test("themes: every theme meets WCAG AA for body text and AA-large for accent", () => {
    for (const id of themes.THEME_IDS) {
        const t = themes.THEMES[id].tokens;
        for (const surface of [t.reader, t.list, t.sidebar, t.listUnread]) {
            assert.ok(themes.contrastRatio(t.text, surface) >= 7, `${id}: text on ${surface}`);
            assert.ok(themes.contrastRatio(t.textWeak, surface) >= 4.5, `${id}: weak text on ${surface}`);
        }
        assert.ok(themes.contrastRatio(t.accent, t.accentText) >= 4.5, `${id}: accent text`);
        assert.ok(themes.contrastRatio(t.accent, t.reader) >= 3, `${id}: accent on reader`);
    }
});

test("themes: accent presets readable in both modes", () => {
    for (const p of themes.ACCENT_PRESETS.filter((x) => x.light)) {
        assert.ok(themes.contrastRatio(p.light, "#ffffff") >= 3, `${p.name} light`);
        assert.ok(themes.contrastRatio(p.dark, "#1d2023") >= 3, `${p.name} dark`);
    }
});

test("proton css: token layer sets only custom properties, never content", () => {
    const p = prefs.defaultPrefs();
    for (const id of themes.THEME_IDS) {
        const out = css.buildTokenCss(p, {id, mode: themes.THEMES[id].mode});
        assert.match(out, /--optional-email-item-selected-background-color/);
        assert.doesNotMatch(out, /content\s*:/);
        assert.doesNotMatch(out, /url\(/);
        assert.doesNotMatch(out, /iframe/);
    }
});

test("proton css: base layer hides Proton AI entry points only when asked", () => {
    const p = prefs.defaultPrefs();
    assert.match(css.buildBaseCss(p), /lumo-troubleshoot-launcher/);
    p.privacy.hideProtonAi = false;
    assert.doesNotMatch(css.buildBaseCss(p), /lumo/);
});

test("proton css: refinements never target message bodies or load resources", () => {
    const refinements = fs.readFileSync(path.resolve(import.meta.dirname, "..", "..", "resources", "proton", "refinements.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    assert.doesNotMatch(refinements, /iframe|url\(|@import|content\s*:/i);
});

test("title parsing never exposes addresses", () => {
    assert.deepEqual(title.parseProtonTitle("(3) Inbox | someone@proton.me | Proton Mail"), {view: "Inbox", unread: 3});
    assert.deepEqual(title.parseProtonTitle("Archive | someone@proton.me | Proton Mail"), {view: "Archive", unread: 0});
    assert.equal(title.parseProtonTitle("someone@proton.me").view, "");
    assert.equal(title.parseProtonTitle("Proton Mail").view, "");
});

test("network policy", () => {
    const on = {blockTelemetry: true, blockThirdParty: true};
    const d = (url, type = "xhr", pol = on) => network.decideRequest(url, type, pol);
    assert.equal(d("https://mail.proton.me/api/mail/v4/messages").cancel, false);
    assert.equal(d("https://account.proton.me/api/auth/v4").cancel, false);
    assert.equal(d("wss://mail.proton.me/api/events").cancel, false);
    assert.equal(d("http://mail.proton.me/").cancel, true);
    assert.equal(d("https://mail.proton.me/api/data/v1/stats").reason, "telemetry");
    assert.equal(d("https://mail.proton.me/api/data/v1/metrics").reason, "telemetry");
    assert.equal(d("https://mail.proton.me/api/core/v4/reports/sentry/x").reason, "telemetry");
    assert.equal(d("https://reports.proton.me/reports/csp").reason, "telemetry");
    assert.equal(d("https://mail.proton.me/api/core/v4/reports/bug").cancel, false);
    assert.equal(d("https://mail.proton.me/api/data/v1/stats", "xhr", {blockTelemetry: false, blockThirdParty: true}).cancel, false);
    assert.equal(d("https://cdn.example.com/x.js", "script").reason, "third-party");
    assert.equal(d("https://fonts.example.com/f.woff2", "font").reason, "third-party");
    assert.equal(d("https://img.example.com/a.png", "image").cancel, false);
    assert.equal(d("http://img.example.com/a.png", "image").cancel, false);
    assert.equal(d("https://evil.example/collect", "xhr").cancel, true);
    assert.equal(d("https://evil.protonmail.com.example/x", "xhr").cancel, true);
    assert.equal(d("blob:https://mail.proton.me/abc", "other").cancel, false);
});

test("user agent purification", () => {
    const ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) calyx-mail/1.0.0 Chrome/140.0.0.0 Electron/45.8.1 Safari/537.36";
    const out = network.purifyUserAgent(ua);
    assert.doesNotMatch(out, /Electron|calyx/i);
    assert.match(out, /Chrome\/140/);
});

test("storage classification", () => {
    const c = (p) => storage.classify(p.split("/"));
    assert.equal(c("Partitions/proton/Cache/Cache_Data/f_000001"), "httpCache");
    assert.equal(c("Partitions/proton/Code Cache/js/index"), "codeCache");
    assert.equal(c("Partitions/proton/GPUCache/data_1"), "gpuCache");
    assert.equal(c("Partitions/proton/IndexedDB/https_mail.proton.me_0.indexeddb.leveldb/000003.log"), "siteDataIndexedDb");
    assert.equal(c("Partitions/proton/Local Storage/leveldb/000003.log"), "siteDataLocalStorage");
    assert.equal(c("Partitions/proton/Network/Cookies"), "siteDataCookies");
    assert.equal(c("Partitions/proton/Service Worker/Database/000001.log"), "serviceWorker");
    assert.equal(c("Crashpad/reports/x.dmp"), "crashReports");
    assert.equal(c("logs/calyx.log"), "logs");
    assert.equal(c("preferences.json"), "preferences");
});

test("logger sanitises URLs, addresses and tokens", () => {
    const s = logger.sanitize("failed https://mail.proton.me/u/0/inbox/abc?x=1 for someone@proton.me token AbCdEfGhIjKlMnOpQrStUvWxYz0123456789 C:\\Users\\Alice\\AppData");
    assert.doesNotMatch(s, /inbox|someone@|AbCdEfGh|Alice/);
    assert.match(s, /https:\/\/mail\.proton\.me\/…/);
});

test("preload allow-list matches the shared IPC contract", () => {
    const preload = fs.readFileSync(path.join(dist, "preload", "shell.js"), "utf8");
    for (const ch of ipc.INVOKE_CHANNELS) assert.ok(preload.includes(`"${ch}"`), `preload missing ${ch}`);
    for (const ch of ipc.EVENT_CHANNELS) assert.ok(preload.includes(`"${ch}"`), `preload missing ${ch}`);
});

test("update helpers parse installer names and compare versions", () => {
    const {installerVersion} = require(path.join(dist, "main", "integration.js"));
    const {isNewerVersion} = require(path.join(dist, "main", "updater.js"));
    assert.equal(installerVersion("C:\\Downloads\\Calyx-Setup-1.2.3.exe"), "1.2.3");
    assert.equal(installerVersion("Calyx-Portable-1.2.3.exe"), null);
    assert.equal(installerVersion("evil.exe"), null);
    assert.equal(isNewerVersion("1.0.2", "1.0.1"), true);
    assert.equal(isNewerVersion("1.10.0", "1.9.9"), true);
    assert.equal(isNewerVersion("1.0.1", "1.0.1"), false);
    assert.equal(isNewerVersion("0.9.9", "1.0.0"), false);
    assert.equal(isNewerVersion("1.2.0", "1.2.0-beta.2"), true, "a release replaces its betas");
    assert.equal(isNewerVersion("1.2.0-beta.2", "1.2.0"), false);
    assert.equal(isNewerVersion("1.2.0-beta.10", "1.2.0-beta.9"), true);
    assert.equal(isNewerVersion("garbage", "1.0.0"), false);
});

test("updater: release parsing, checksums and package choice", () => {
    const u = require(path.join(dist, "main", "updater.js"));
    const base = "https://github.com/JurgenLeitner/calyx-mail/releases/download/v1.3.0/";
    const rel = u.parseRelease({
        tag_name: "v1.3.0",
        body: "notes",
        assets: [
            {name: "Calyx-Setup-1.3.0.exe", browser_download_url: base + "Calyx-Setup-1.3.0.exe", size: 10},
            {name: "evil.exe", browser_download_url: "https://example.com/evil.exe", size: 10},
            {name: "../x.exe", browser_download_url: base + "../x.exe", size: 10},
        ],
    });
    assert.equal(rel.version, "1.3.0");
    assert.deepEqual(rel.assets.map((a) => a.name), ["Calyx-Setup-1.3.0.exe"], "only this repository's release files are accepted");
    assert.equal(u.parseRelease({tag_name: "v1.3.0", prerelease: true, assets: []}), null);
    assert.equal(u.parseRelease({tag_name: "latest", assets: []}), null);

    const sums = u.parseSums(`${"a".repeat(64)} *Calyx-Setup-1.3.0.exe\r\n${"B".repeat(64)}  Calyx-1.3.0-mac-arm64.dmg\nnonsense`);
    assert.equal(sums.get("Calyx-Setup-1.3.0.exe"), "a".repeat(64));
    assert.equal(sums.get("Calyx-1.3.0-mac-arm64.dmg"), "b".repeat(64));
    assert.equal(sums.size, 2);

    const env = {platform: "win32", arch: "x64", portable: false, appImage: false, execPath: "C:\\Calyx\\Calyx.exe"};
    assert.equal(u.choosePlan("1.3.0", env).file, "Calyx-Setup-1.3.0.exe");
    assert.equal(u.choosePlan("1.3.0", {...env, portable: true}).file, "Calyx-Portable-1.3.0.exe");
    assert.equal(u.choosePlan("1.3.0", {...env, platform: "darwin", arch: "arm64"}).file, "Calyx-1.3.0-mac-arm64.dmg");
    assert.equal(u.choosePlan("1.3.0", {...env, platform: "darwin", arch: "x64"}).sums, "SHA256SUMS-mac.txt");
    assert.equal(u.choosePlan("1.3.0", {...env, platform: "linux", appImage: true}).file, "Calyx-1.3.0-x86_64.AppImage");
    assert.equal(u.choosePlan("1.3.0", {...env, platform: "linux", execPath: "/opt/Calyx/calyx"}).file, "calyx-1.3.0-x64.pacman");
    assert.equal(u.choosePlan("1.3.0", {...env, platform: "linux", execPath: "/home/u/Calyx/calyx"}).file, "Calyx-1.3.0-x64.tar.gz");
    assert.equal(u.choosePlan("1.3.0", {...env, platform: "linux", arch: "arm64"}), null);
});

test("viewer file rules: kinds, dangerous types and safe names", () => {
    const v = require(path.join(dist, "shared", "viewer.js"));
    const k = (n, m = "") => v.describeFile(n, m, 10);
    assert.equal(k("a.pdf").kind, "pdf");
    assert.equal(k("a.DOCX").kind, "docx");
    assert.equal(k("a.xlsm").kind, "sheet");
    assert.match(k("a.xlsm").typeLabel, /macros never run/);
    assert.equal(k("a.pptx").kind, "pptx");
    assert.equal(k("a.csv").kind, "csv");
    assert.equal(k("photo.jpeg").kind, "image");
    assert.equal(k("clip.mp4").kind, "video");
    assert.equal(k("x.zip").kind, "archive");
    assert.equal(k("noext", "application/pdf").kind, "pdf");
    assert.equal(k("weird.bin", "application/octet-stream").kind, "unsupported");
    for (const n of ["setup.exe", "run.bat", "x.ps1", "a.lnk", "m.msi", "s.js", "s.vbs", "x.hta", "app.AppImage", "i.iso"]) assert.equal(k(n).dangerous, true, n);
    for (const n of ["a.pdf", "b.docx", "c.png", "d.txt"]) assert.equal(k(n).dangerous, false, n);
    // Scripts are shown as text, never run.
    assert.equal(k("s.js").kind, "text");
    assert.equal(k("x.ps1").kind, "text");
    assert.equal(k("setup.exe").kind, "unsupported");
    // Names: no paths, no control or bidi characters, no leading dots.
    assert.equal(v.cleanFileName("..\\..\\evil/../x.pdf"), "x.pdf");
    assert.equal(v.cleanFileName("in\u202evoice.pdf"), "invoice.pdf");
    assert.equal(v.cleanFileName(".hidden"), "hidden");
    assert.equal(v.cleanFileName(""), "attachment");
    assert.equal(v.cleanFileName('a<b>:"c|?*.txt'), "a_b___c___.txt");
});

test("preview temp files are classified and the viewer preload allow-list is narrow", () => {
    assert.equal(storage.classify(["Preview Temp", "abc", "file.pdf"]), "previewTemp");
    const pre = fs.readFileSync(path.join(dist, "preload", "viewer.js"), "utf8");
    for (const ch of ["viewer:init", "viewer:file", "viewer:download", "viewer:open-external", "viewer:open-link"]) assert.ok(pre.includes(`"${ch}"`), ch);
    assert.ok(!/prefs:|app:action|storage:/.test(pre), "viewer preload must not expose shell channels");
});

test("mailbox extras: all on for Windows/Linux; macOS gets dates and message windows only", () => {
    const p = prefs.defaultPrefs();
    for (const platform of ["win32", "linux"]) {
        const x = prefs.mailboxExtras(p, platform);
        assert.deepEqual(x, {listDates: true, labelsFirst: true, hideUpsell: true, doubleClickWindow: true, wideResize: true});
        const layout = css.buildLayoutCss(p, platform);
        assert.match(layout, /cta:/);
        assert.match(layout, /toggle-labels/);
        assert.match(layout, /data-calyx-date/);
        assert.match(layout, /--calyx-list-width/);
        // The only generated content is Calyx's own date label; nothing is loaded.
        assert.deepEqual(layout.match(/content\s*:[^;]+/g), ["content: attr(data-calyx-date)"]);
        assert.doesNotMatch(layout, /url\(|@import/);
    }
    const mac = css.buildLayoutCss(p, "darwin");
    assert.doesNotMatch(mac, /cta:|toggle-labels|calyx-list-width/);
    assert.match(mac, /data-calyx-date/);
    assert.deepEqual(prefs.mailboxExtras(p, "darwin"), {listDates: true, labelsFirst: false, hideUpsell: false, doubleClickWindow: true, wideResize: false});
    // The gear is hidden everywhere (base layer).
    assert.match(css.buildBaseCss(p), /settings-drawer-app-button:settings-icon/);

    p.layout.listDates = "proton";
    p.layout.labelsFirst = false;
    p.layout.hideUpsell = false;
    p.layout.wideResize = false;
    assert.doesNotMatch(css.buildLayoutCss(p, "win32"), /cta:|toggle-labels|data-calyx|calyx-list-width/);
});

test("mailbox prefs are sanitised", () => {
    const p = prefs.sanitizePrefs({layout: {listDates: "weird", labelsFirst: "yes", listRatio: 5, hideUpsell: false}});
    assert.equal(p.layout.listDates, "actual");
    assert.equal(p.layout.labelsFirst, true);
    assert.equal(p.layout.listRatio, 0.9);
    assert.equal(p.layout.hideUpsell, false);
    assert.equal(prefs.sanitizePrefs({layout: {listRatio: "0.4"}}).layout.listRatio, null);
});

test("message window URL is built only from a valid label and message ID", () => {
    const {readerUrl} = require(path.join(dist, "main", "mailbox.js"));
    const id = "aB3_dE-fGh1jK2lM==";
    assert.equal(readerUrl("/u/0/inbox", id), `https://mail.proton.me/u/0/inbox/${id}`);
    assert.equal(readerUrl("/u/1/inbox/otherID12345", id), `https://mail.proton.me/u/1/inbox/${id}`);
    assert.equal(readerUrl("/inbox", id), `https://mail.proton.me/inbox/${id}`);
    assert.equal(readerUrl("/u/0/inbox", "../../evil"), null);
    assert.equal(readerUrl("/u/0/", id), null);
    assert.equal(readerUrl("/u/0/in box", id), null);
    assert.equal(readerUrl(null, id), null);
});

test("prefs: spelling languages keep English, drop unknown ids; taskbar icon and link hints default on", () => {
    const d = prefs.defaultPrefs();
    assert.deepEqual(d.privacy.spellLanguages, ["en"]);
    assert.equal(d.privacy.linkHints, true);
    assert.equal(d.tray.keepTaskbarIcon, true);
    const s = prefs.sanitizePrefs({privacy: {spellLanguages: ["de", "xx", "__proto__", "fr"], linkHints: "yes"}, tray: {keepTaskbarIcon: false}});
    assert.deepEqual(s.privacy.spellLanguages, ["en", "fr", "de"]);
    assert.equal(s.privacy.linkHints, true);
    assert.equal(s.tray.keepTaskbarIcon, false);
});

test("link hints: outside web links only, shown as the browser would open them", () => {
    const menu = require(path.join(dist, "main", "context-menu.js"));
    const inApp = (u) => /^https:\/\/(mail|account)\.proton\.me\//.test(u);
    assert.equal(menu.linkHintText("https://example.com/a?b=1", inApp), "https://example.com/a?b=1  ·  Click to open in your browser");
    assert.equal(menu.linkHintText("https://раураl.com/", inApp), "https://xn--l-7sba6dbr.com/  ·  Click to open in your browser", "look-alike domains are shown in punycode");
    assert.equal(menu.linkHintText("https://mail.proton.me/u/0/inbox", inApp), null);
    assert.equal(menu.linkHintText("mailto:someone@example.invalid", inApp), null);
    assert.equal(menu.linkHintText("javascript:alert(1)", inApp), null);
    assert.equal(menu.linkHintText("", inApp), null);
    assert.ok(menu.linkHintText(`https://example.com/${"x".repeat(500)}`, inApp).length < 360);
    assert.equal(menu.mailAddress("mailto:a%40b@example.invalid?subject=x"), "a@b@example.invalid");
});

test("prefs: pasted-text font and size come from the fixed lists", () => {
    const d = prefs.defaultPrefs();
    assert.deepEqual(d.composer, {paste: "font", pasteFont: "helvetica", pasteSize: 14});
    const s = prefs.sanitizePrefs({composer: {paste: "bogus", pasteFont: "Comic Sans; } body { display:none", pasteSize: 99}});
    assert.deepEqual(s.composer, d.composer);
    const ok = prefs.sanitizePrefs({composer: {paste: "plain", pasteFont: "georgia", pasteSize: 18}});
    assert.deepEqual(ok.composer, {paste: "plain", pasteFont: "georgia", pasteSize: 18});
    const composer = require(path.join(dist, "main", "composer.js"));
    assert.deepEqual(composer.pasteStyle(ok.composer), {mode: "plain", font: "Georgia, serif", size: 18});
});

const launch = require(path.join(dist, "main", "launch-args.js"));

test("launch arguments: files, switches, links and hostile input", () => {
    const cwd = path.resolve("/work");
    const abs = path.resolve("/data/Report 1.docx");
    const parse = (...a) => launch.parseLaunchArgs(a, cwd, [cwd]);
    assert.deepEqual(parse(), {mailto: null, files: []});
    assert.deepEqual(parse("--safe-mode", "--", abs, "b.txt", abs).files, [abs, path.join(cwd, "b.txt")]);
    assert.deepEqual(parse(".", "--remote-debugging-port=0").files, []);
    assert.deepEqual(parse("--", "--odd name.txt").files, [path.join(cwd, "--odd name.txt")]);
    assert.deepEqual(parse("https://example.com/x", "calyx://app/").files, []);
    // The link handler takes one link and never a file, wherever it stands.
    assert.deepEqual(parse("--mail-link", "--", "mailto:a@example.com", abs), {mailto: "mailto:a@example.com", files: []});
    assert.deepEqual(parse(abs, "--mail-link", "--", "x"), {mailto: null, files: []});
    assert.deepEqual(parse(abs, "mailto:a@example.com").files, []);
});

test("mail links: only the fields Proton knows, no header injection", () => {
    const c = launch.cleanMailto;
    assert.equal(c("https://example.com"), null);
    assert.equal(c("mailto:" + "a".repeat(40000)), null);
    assert.equal(c("MAILTO:a@example.com,b@example.com"), "mailto:a@example.com,b@example.com");
    assert.equal(c("mailto:a@example.com?attach=C:\\x&subject=Hi%20you&body=1%0D%0A2"), "mailto:a@example.com?subject=Hi%20you&body=1%0D%0A2");
    assert.equal(c("mailto:?to=a@example.com&to=b@example.com"), "mailto:a@example.com,b@example.com");
    assert.equal(c("mailto:a@example.com?subject=x%0ABcc:%20e@example.com"), "mailto:a@example.com?subject=x%20Bcc%3A%20e%40example.com");
    assert.equal(c("mailto:a@example.com?subject=100%"), "mailto:a@example.com?subject=100%25");
    assert.equal(c("mailto:"), "mailto:");
});
