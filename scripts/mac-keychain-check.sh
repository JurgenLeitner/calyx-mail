#!/bin/bash
# CI Macs only: what happens when macOS has to ask before Calyx may use its Keychain item.
set -u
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
m=$(mktemp -d); hdiutil attach -nobrowse -quiet -mountpoint "$m" dl/Calyx-1.5.1-mac-x64.dmg
rm -rf /Applications/Calyx.app; ditto "$m/Calyx.app" /Applications/Calyx.app; hdiutil detach -quiet "$m"
security delete-generic-password -s "Calyx Safe Storage" >/dev/null 2>&1
calyx no-item
foreign_item Calyx
calyx must-ask
exit 0
