#!/bin/bash
# CI Macs only: what happens when macOS has to ask before Calyx may use its Keychain item.
set -u
ARCH=$([ "$(uname -m)" = arm64 ] && echo arm64 || echo x64)
sw_vers -productVersion; uname -m
[ "${GITHUB_ACTIONS:-}" = "true" ] || { echo "CI only"; exit 1; }
mkdir -p out
cat > /tmp/windows.swift <<'SWIFT'
import CoreGraphics
let l = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
var s: [String] = []
for w in l {
    let o = w[kCGWindowOwnerName as String] as? String ?? "?"
    if ["Calyx", "CalyxProbe", "Electron", "SecurityAgent", "CoreServicesUIAgent"].contains(o) {
        let b = w[kCGWindowBounds as String] as? [String: Any] ?? [:]
        s.append("\(o) \(b["Width"] ?? "")x\(b["Height"] ?? "")")
    }
}
print(s.isEmpty ? "none" : s.joined(separator: ", "))
SWIFT
swiftc /tmp/windows.swift -o /tmp/windows
# An item made by another program: Calyx is not on its access list, so macOS asks.
foreign_item() {
    security delete-generic-password -s "$1 Safe Storage" >/dev/null 2>&1
    security add-generic-password -s "$1 Safe Storage" -a "$1" -w "c3ludGhldGljLXRlc3Q=" -T /usr/bin/security
}
watch_windows() { # name, seconds
    for i in $(seq 1 "$2"); do echo "  +${i}s windows: $(/tmp/windows)"; [ $((i % 6)) = 0 ] && screencapture -x "out/$1-$i.png"; sleep 1; done | uniq -f 2
}

probe() { # name
    echo; echo "=== probe: $1"
    export PROBE_LOG="$PWD/out/probe-$1.log" PROBE_DATA="$(mktemp -d)"
    ./probe/Electron.app/Contents/MacOS/Electron test/mac-probe >"out/probe-$1-stderr.txt" 2>&1 &
    watch_windows "probe-$1" 32
    cat "$PROBE_LOG"
    pkill -9 -f probe/Electron.app; pkill SecurityAgent; sleep 2
}
mkdir -p probe && ditto node_modules/electron/dist/Electron.app probe/Electron.app
node --input-type=module -e '
const {flipFuses, FuseVersion, FuseV1Options} = await import("@electron/fuses");
await flipFuses("probe/Electron.app", {version: FuseVersion.V1, resetAdHocDarwinSignature: true, [FuseV1Options.EnableCookieEncryption]: true});
console.log("fuse set");'
codesign --force --deep --sign - probe/Electron.app 2>&1
for n in CalyxProbe calyx-keychain-probe Electron Chromium; do security delete-generic-password -s "$n Safe Storage" >/dev/null 2>&1; done
probe no-item
echo "items created:"; security dump-keychain 2>/dev/null | grep -i "safe storage"
foreign_item CalyxProbe
probe must-ask

calyx() { # name
    echo; echo "=== published 1.5.1: $1"
    rm -rf "$HOME/Library/Application Support/Calyx"
    /Applications/Calyx.app/Contents/MacOS/Calyx >"out/calyx-$1-stderr.txt" 2>&1 &
    watch_windows "calyx-$1" 24
    local pid; pid=$(pgrep -x Calyx | head -1)
    [ -n "$pid" ] && { sample "$pid" 2 -file "out/calyx-$1-main.txt" >/dev/null 2>&1; echo "  waiting in Keychain: $(grep -cE 'SecKeychain|SecItem' "out/calyx-$1-main.txt")"; grep -m1 -A60 "Call graph" "out/calyx-$1-main.txt" | cut -c1-140; }
    pkill -9 -x Calyx; pkill -9 -f Calyx.app; pkill SecurityAgent; sleep 2
}
m=$(mktemp -d); hdiutil attach -nobrowse -quiet -mountpoint "$m" dl/Calyx-1.5.1-mac-$ARCH.dmg
rm -rf /Applications/Calyx.app; ditto "$m/Calyx.app" /Applications/Calyx.app; hdiutil detach -quiet "$m"
security delete-generic-password -s "Calyx Safe Storage" >/dev/null 2>&1
calyx no-item
foreign_item Calyx
calyx must-ask

# ---- the new build with the note
OUTDIR=release/$([ "$ARCH" = arm64 ] && echo mac-arm64 || echo mac)
DATA="$HOME/Library/Application Support/Calyx"
[ -d "$OUTDIR/Calyx.app" ] || { echo "RESULT new build missing"; exit 1; }
rm -rf /Applications/Calyx.app; ditto "$OUTDIR/Calyx.app" /Applications/Calyx.app
start() { open -a /Applications/Calyx.app; sleep 6; }
stop() { pkill -9 -x Calyx; pkill -9 -f Calyx.app; pkill SecurityAgent; sleep 2; }
shot() { echo "  $1 windows: $(/tmp/windows)"; screencapture -x "out/new-$1.png"; }
press_continue() { osascript -e 'tell application "System Events" to tell process "Calyx" to click button "Continue" of window 1' 2>&1 || osascript -e 'tell application "System Events" to key code 36' 2>&1; }

echo; echo "=== new build: macOS must ask"
rm -rf "$DATA"; foreign_item Calyx
start; shot ask-1-note
press_continue; sleep 6; shot ask-2-after-continue
[ -f "$DATA/keychain-note.json" ] && echo "RESULT note wrongly marked as seen" || echo "RESULT note not marked as seen while waiting (right)"
stop
start; shot ask-3-started-again; stop

echo; echo "=== new build: nothing to ask"
rm -rf "$DATA"; security delete-generic-password -s "Calyx Safe Storage" >/dev/null 2>&1
start; shot free-1-note
press_continue; sleep 20; shot free-2-after-continue
cat "$DATA/keychain-note.json" 2>/dev/null && echo "  RESULT note marked as seen (right)" || echo "RESULT note NOT marked as seen"
stop
start; sleep 6; shot free-3-second-start; stop
exit 0
