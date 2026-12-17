// Build: compile TypeScript and assemble dist/ui (the shell UI served over calyx://app).
import {execFileSync} from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const tsc = path.join(root, "node_modules", "typescript", "bin", "tsc");

fs.rmSync(dist, {recursive: true, force: true});

const run = (project) => execFileSync(process.execPath, [tsc, "-p", project], {cwd: root, stdio: "inherit"});
run("tsconfig.main.json");
run("tsconfig.renderer.json");

const ui = path.join(dist, "ui");
fs.cpSync(path.join(dist, "renderer-build"), ui, {recursive: true});
fs.rmSync(path.join(dist, "renderer-build"), {recursive: true, force: true});

for (const f of fs.readdirSync(path.join(root, "src", "renderer"))) {
    if (/\.(html|css|svg)$/.test(f)) fs.copyFileSync(path.join(root, "src", "renderer", f), path.join(ui, "renderer", f));
}

const fonts = path.join(ui, "fonts");
fs.mkdirSync(fonts, {recursive: true});
const inter = path.join(root, "node_modules", "@fontsource-variable", "inter");
fs.copyFileSync(path.join(inter, "files", "inter-latin-wght-normal.woff2"), path.join(fonts, "inter-latin-wght-normal.woff2"));
fs.copyFileSync(path.join(inter, "LICENSE"), path.join(fonts, "Inter-LICENSE.txt"));

console.log("build complete");
