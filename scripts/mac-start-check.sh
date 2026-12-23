#!/bin/bash
# Diagnostic for CI Macs only: installs the published builds from dl/<version> and
# records whether Calyx shows a window, whether macOS asks something, and where the
# main process is waiting. It deletes the Calyx data folder and Keychain entry, so
# it refuses to run anywhere but GitHub Actions.
set -u
[ "${GITHUB_ACTIONS:-}" = "true" ] || { echo "CI only"; exit 1; }
mkdir -p out
DATA="$HOME/Library/Application Support/Calyx"

cat > out/windows.swift <<'SWIFT'
import CoreGraphics
let l = CGWindowListCopyWindowInfo([.optionAll], kCGNullWindowID) as? [[String: Any]] ?? []
for w in l {
    let o = w[kCGWindowOwnerName as String] as? String ?? "?"
    if ["Calyx", "SecurityAgent", "CoreServicesUIAgent", "UserNotificationCenter", "universalAccessAuthWarn"].contains(o) {
        let b = w[kCGWindowBounds as String] as? [String: Any] ?? [:]
        print("   window:", o, "layer", w[kCGWindowLayer as String] ?? "", "onscreen", w[kCGWindowIsOnscreen as String] ?? 0, "size", b["Width"] ?? "", "x", b["Height"] ?? "")
    }
}
SWIFT
swiftc out/windows.swift -o out/windows || echo "window lister did not compile"

install() {
    local m; m=$(mktemp -d)
    hdiutil attach -nobrowse -quiet -mountpoint "$m" "dl/$1/Calyx-$1-mac-arm64.dmg"
    rm -rf /Applications/Calyx.app
    ditto "$m/Calyx.app" /Applications/Calyx.app
    hdiutil detach -quiet "$m"
}
fresh() {
    rm -rf "$DATA"
    security delete-generic-password -s "Calyx Safe Storage" >/dev/null 2>&1
}
observe() { # name, extra app arguments
    local name=$1; shift
    echo; echo "=== $name"
    open -a /Applications/Calyx.app --args "$@" || echo "   open failed"
    for t in 5 20; do
        [ $t = 5 ] && sleep 5 || sleep 15
        echo " -- after ${t}s"
        pgrep -x Calyx >/dev/null && echo "   main process running" || echo "   main process NOT running"
        ./out/windows
    done
    screencapture -x "out/$name.png" || echo "   no screenshot"
    local pid; pid=$(pgrep -x Calyx | head -1)
    if [ -n "$pid" ]; then
        ps -o pid,stat,%cpu,etime -p "$pid"
        sample "$pid" 3 -file "out/$name-main.txt" >/dev/null 2>&1
        echo " -- main thread"; grep -A45 "Call graph" "out/$name-main.txt" | cut -c1-150
        local net; net=$(pgrep -f "utility-sub-type=network" | head -1)
        [ -n "$net" ] && { sample "$net" 2 -file "out/$name-network.txt" >/dev/null 2>&1; grep -iE "SecKeychain|SecItem|securityd" "out/$name-network.txt" | head -5; }
        grep -iE "SecKeychain|SecItem" "out/$name-main.txt" | head -5
    fi
    echo " -- app log"; cat "$DATA/logs/calyx.log" 2>/dev/null
    # Normal quit; a process that ignores it is unresponsive.
    osascript -e 'with timeout of 10 seconds' -e 'tell application "Calyx" to quit' -e 'end timeout' 2>&1
    sleep 5
    pgrep -x Calyx >/dev/null && { echo "   DID NOT QUIT"; pkill -9 -x Calyx; pkill -9 -f Calyx.app; } || echo "   quit normally"
    pkill -x SecurityAgent; sleep 1
}

sw_vers; uname -m; sysctl -n machdep.cpu.brand_string
install 1.5.1
codesign --verify --deep --strict --verbose=2 /Applications/Calyx.app 2>&1 | tail -3
fresh; observe 1-first-start
observe 2-second-start
fresh; observe 3-first-start-no-gpu --disable-gpu
fresh; install 1.5.0; observe 4-old-version-150
install 1.5.1; observe 5-updated-from-150
ls ~/Library/Logs/DiagnosticReports 2>/dev/null
cp ~/Library/Logs/DiagnosticReports/Calyx* out/ 2>/dev/null
rm -f out/windows out/windows.swift
exit 0
