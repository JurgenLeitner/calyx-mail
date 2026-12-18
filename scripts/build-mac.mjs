// macOS packages (run on a Mac, e.g. GitHub Actions macos runner).
// electron-builder has no ad-hoc signing, and Apple Silicon refuses unsigned code, so:
//   1. pack Calyx.app (fuses flipped, asar integrity recorded),
//   2. sign the whole bundle ad hoc with codesign and verify it,
//   3. build the .dmg and .zip from that signed app.
// No Apple Developer ID is used: first launch needs the user's approval in macOS.
import {execFileSync} from "node:child_process";
import fs from "node:fs";
import path from "node:path";

if (process.platform !== "darwin") {
    console.error("build-mac: must run on macOS");
    process.exit(1);
}
const root = path.resolve(import.meta.dirname, "..");
const builder = path.join(root, "node_modules", ".bin", "electron-builder");
const run = (cmd, args) => execFileSync(cmd, args, {cwd: root, stdio: "inherit", env: {...process.env, CSC_IDENTITY_AUTO_DISCOVERY: "false"}});
const archs = (process.env.CALYX_MAC_ARCHS || "arm64,x64").split(",").map((a) => a.trim()).filter(Boolean);

for (const arch of archs) {
    const outDir = path.join(root, "release", arch === "x64" ? "mac" : `mac-${arch}`);
    fs.rmSync(outDir, {recursive: true, force: true});
    run(builder, ["--mac", "dir", `--${arch}`, "--publish", "never"]);
    const appPath = path.join(outDir, "Calyx.app");
    if (!fs.existsSync(appPath)) throw new Error(`missing ${appPath}`);
    run("codesign", ["--force", "--deep", "--sign", "-", "--timestamp=none", appPath]);
    run("codesign", ["--verify", "--deep", "--strict", "--verbose=2", appPath]);
    run(builder, ["--mac", "dmg", "zip", `--${arch}`, "--prepackaged", appPath, "--publish", "never"]);
}
console.log("build-mac: done");
