// Render assets/icon.svg to PNGs with Electron's own renderer (no external tools).
// Usage: npm run icons
const {app, BrowserWindow, nativeImage} = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const jobs = [];
// App and tray icons: the artwork's own pixels, resized only (no page rendering, so no colour
// management touches them). The app icon sits on the standard 896 px tile with a 64 px margin.
const artImage = () => nativeImage.createFromPath(path.join(root, "assets", "icon-art.png"));
const bitmaps = [
    {file: path.join(root, "build", "icon.png"), size: 1024, tile: 896},
    {file: path.join(root, "resources", "icons", "icon.png"), size: 512, tile: 448},
    {file: path.join(root, "resources", "icons", "tray.png"), size: 64, tile: 64},
    {file: path.join(root, "src", "renderer", "brand.png"), size: 64, tile: 64},
];
const writeBitmap = ({file, size, tile}) => {
    const art = artImage().resize({width: tile, height: tile, quality: "best"});
    const src = art.toBitmap(); // BGRA
    const out = Buffer.alloc(size * size * 4); // transparent
    const off = (size - tile) / 2;
    for (let y = 0; y < tile; y++) src.copy(out, ((y + off) * size + off) * 4, y * tile * 4, (y + 1) * tile * 4);
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, nativeImage.createFromBitmap(out, {width: size, height: size}).toPNG());
    console.log("wrote", path.relative(root, file));
};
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
    for (const b of bitmaps) writeBitmap(b);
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
