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

// Static files of the shell, the attachment viewer and its render frame.
const copyStatic = (srcDir, outDir) => {
    for (const e of fs.readdirSync(srcDir, {withFileTypes: true})) {
        const from = path.join(srcDir, e.name);
        const to = path.join(outDir, e.name);
        if (e.isDirectory()) copyStatic(from, to);
        else if (/\.(html|css|svg|png)$/.test(e.name)) {
            fs.mkdirSync(outDir, {recursive: true});
            fs.copyFileSync(from, to);
        }
    }
};
copyStatic(path.join(root, "src", "renderer"), path.join(ui, "renderer"));

// Attachment renderers: maintained open-source libraries, bundled locally (never loaded from the network).
const vendor = path.join(ui, "vendor");
const nm = path.join(root, "node_modules");
const vend = (pkg, files, dest = pkg) => {
    for (const f of files) {
        const from = path.join(nm, pkg, f);
        const to = path.join(vendor, dest, path.basename(f));
        fs.mkdirSync(path.dirname(to), {recursive: true});
        fs.cpSync(from, to, {recursive: true});
    }
};
vend("pdfjs-dist", ["build/pdf.min.mjs", "build/pdf.worker.min.mjs", "web/pdf_viewer.mjs", "web/pdf_viewer.css", "web/images", "cmaps", "standard_fonts", "wasm", "iccs", "LICENSE"], "pdfjs");
vend("jszip", ["dist/jszip.min.js", "LICENSE.markdown"]);
vend("docx-preview", ["dist/docx-preview.min.js", "LICENSE"]);
vend("xlsx", ["xlsx.mjs", "LICENSE"]);
vend("fflate", ["esm/browser.js", "LICENSE"]);

const fonts = path.join(ui, "fonts");
fs.mkdirSync(fonts, {recursive: true});
const inter = path.join(root, "node_modules", "@fontsource-variable", "inter");
fs.copyFileSync(path.join(inter, "files", "inter-latin-wght-normal.woff2"), path.join(fonts, "inter-latin-wght-normal.woff2"));
fs.copyFileSync(path.join(inter, "LICENSE"), path.join(fonts, "Inter-LICENSE.txt"));

console.log("build complete");
