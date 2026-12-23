// CI probe: records which start-up step makes macOS ask for the Keychain item.
// A blocked main process shows up as missing ticks. Synthetic; loads nothing remote.
const {app, dialog, session, BrowserWindow, net} = require("electron");
const fs = require("node:fs");
const t0 = Date.now();
const say = (m) => fs.appendFileSync(process.env.PROBE_LOG, `${String(Date.now() - t0).padStart(6)} ms  ${m}\n`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.setName("CalyxProbe");
app.setPath("userData", process.env.PROBE_DATA);
let last = Date.now();
setInterval(() => {
    const gap = Date.now() - last;
    if (gap > 1500) say(`main process was blocked for ${gap} ms`);
    last = Date.now();
}, 200);
say("script start");
app.whenReady().then(async () => {
    say("ready");
    await sleep(4000);
    say("step 1: native dialog");
    const ac = new AbortController();
    setTimeout(() => ac.abort(), 4000);
    await dialog.showMessageBox({message: "PROBE NOTE", buttons: ["Continue"], signal: ac.signal});
    say("dialog closed");
    say("step 2: default session object"); void session.defaultSession; await sleep(3000);
    say("step 3: window with a local page (default session)");
    const w = new BrowserWindow({width: 700, height: 400});
    w.loadURL("data:text/html,<h1>PROBE WINDOW</h1>").then(() => say("local page loaded"), (e) => say(`local page failed ${e.message}`));
    await sleep(5000);
    say("step 4: persistent partition object"); const s = session.fromPartition("persist:probe"); await sleep(3000);
    say("step 5: cookie in the partition");
    s.cookies.set({url: "https://example.invalid", name: "a", value: "b", expirationDate: Date.now() / 1000 + 9999}).then(() => say("cookie stored"), (e) => say(`cookie failed ${e.message}`));
    await sleep(5000);
    say("end");
    app.quit();
});
