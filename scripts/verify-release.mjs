#!/usr/bin/env node
/**
 * Check a draft GitHub release before publishing it: download every file,
 * compare each with the SHA256SUMS files attached to the same release, and make
 * sure all three platforms are there. Publish only when this passes:
 *
 *   node scripts/verify-release.mjs v1.5.0
 *   gh release edit v1.5.0 --draft=false --latest
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {execFileSync} from "node:child_process";

const tag = process.argv[2];
if (!/^v\d+\.\d+\.\d+$/.test(tag ?? "")) {
    console.error("usage: node scripts/verify-release.mjs vX.Y.Z");
    process.exit(2);
}
const version = tag.slice(1);
const gh = (...args) => execFileSync("gh", args, {encoding: "utf8"});

const info = JSON.parse(gh("release", "view", tag, "--json", "isDraft,assets,body"));
const names = info.assets.map((a) => a.name).sort();
const expected = [
    `Calyx-Setup-${version}.exe`,
    `Calyx-Portable-${version}.exe`,
    `Calyx-${version}-x86_64.AppImage`,
    `calyx-${version}-x64.pacman`,
    `Calyx-${version}-x64.tar.gz`,
    `Calyx-${version}-mac-arm64.dmg`,
    `Calyx-${version}-mac-arm64.zip`,
    `Calyx-${version}-mac-x64.dmg`,
    `Calyx-${version}-mac-x64.zip`,
    "SHA256SUMS-windows.txt",
    "SHA256SUMS-linux.txt",
    "SHA256SUMS-mac.txt",
];
const problems = [];
for (const n of expected) if (!names.includes(n)) problems.push(`missing: ${n}`);
for (const n of names) if (!expected.includes(n)) problems.push(`unexpected file: ${n}`);
if (!/GPL-3\.0/.test(info.body) || !/NOTICE\.md/.test(info.body)) problems.push("release notes lack the licence section (GPL-3.0, LICENSE, NOTICE.md)");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), `calyx-${tag}-`));
try {
    gh("release", "download", tag, "--dir", dir, "--clobber");
    const sums = new Map();
    for (const f of fs.readdirSync(dir).filter((f) => f.startsWith("SHA256SUMS-"))) {
        for (const line of fs.readFileSync(path.join(dir, f), "utf8").split(/\r?\n/)) {
            const m = /^([0-9a-f]{64}) [ *](.+)$/.exec(line.trim());
            if (m) sums.set(path.basename(m[2]), m[1]);
        }
    }
    for (const n of names.filter((n) => !n.startsWith("SHA256SUMS-"))) {
        const want = sums.get(n);
        if (!want) {
            problems.push(`no checksum listed for ${n}`);
            continue;
        }
        const got = crypto.createHash("sha256").update(fs.readFileSync(path.join(dir, n))).digest("hex");
        console.log(`${got === want ? "ok  " : "BAD "} ${n}`);
        if (got !== want) problems.push(`checksum mismatch: ${n}`);
    }
} finally {
    fs.rmSync(dir, {recursive: true, force: true});
}
if (!info.isDraft) console.log("note: the release is already published");
if (problems.length) {
    console.error(`\n${problems.join("\n")}`);
    process.exit(1);
}
console.log(`\n${tag}: all ${names.length} files present and verified${info.isDraft ? "; publish with: gh release edit " + tag + " --draft=false --latest" : ""}`);
