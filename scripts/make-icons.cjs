// Render assets/icon.svg to PNGs with Electron's own renderer (no external tools).
// Usage: npm run icons
const {app, BrowserWindow} = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const jobs = [];
const svg = fs.readFileSync(path.join(root, "assets", "icon.svg"), "utf8");
const outputs = [
    {file: path.join(root, "build", "icon.png"), size: 1024},
    {file: path.join(root, "resources", "icons", "icon.png"), size: 512},
];
jobs.push({svg, outputs});
// Tray (Windows/Linux): a bolder variant that stays legible at 16-32 px.
jobs.push({svg: fs.readFileSync(path.join(root, "assets", "tray.svg"), "utf8"), outputs: [{file: path.join(root, "resources", "icons", "tray.png"), size: 64}]});
// macOS menu bar: monochrome "template" image (black + alpha), 16 pt at 1x and 2x.
jobs.push({
    svg: fs.readFileSync(path.join(root, "assets", "tray-template.svg"), "utf8"),
    outputs: [
        {file: path.join(root, "resources", "icons", "trayTemplate.png"), size: 16},
        {file: path.join(root, "resources", "icons", "trayTemplate@2x.png"), size: 32},
    ],
});

app.disableHardwareAcceleration();
// Keep running between the render passes (each closes its own window).
app.on("window-all-closed", () => undefined);
// Render a 512px logical window at 2x so it fits any screen yet yields 1024px.
app.commandLine.appendSwitch("force-device-scale-factor", "2");
app.whenReady().then(async () => {
    const logical = 512;
    for (const {svg, outputs} of jobs) await render(svg, outputs, logical);
    app.quit();
});

async function render(svg, outputs, logical) {
    const win = new BrowserWindow({width: logical, height: logical, show: false, frame: false, transparent: true, useContentSize: true, enableLargerThanScreen: true, webPreferences: {offscreen: true, sandbox: true}});
    const html = `<html><body style="margin:0;background:transparent;overflow:hidden">${svg.replace("<svg ", `<svg width="${logical}" height="${logical}" `)}</body></html>`;
    await win.loadURL(`data:text/html;base64,${Buffer.from(html).toString("base64")}`);
    await new Promise((r) => setTimeout(r, 400));
    const image = await win.webContents.capturePage({x: 0, y: 0, width: logical, height: logical});
    for (const {file, size: s} of outputs) {
        fs.mkdirSync(path.dirname(file), {recursive: true});
        fs.writeFileSync(file, image.resize({width: s, height: s, quality: "best"}).toPNG());
        console.log("wrote", path.relative(root, file));
    }
    win.destroy();
}
