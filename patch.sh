#!/bin/bash
# GeoSmart for macOS: add AI to your installed GeoGebra Classic 6.
#
#   sudo ./patch.sh                 patch /Applications/GeoGebra Classic 6.app
#   sudo ./patch.sh --restore       put the original files back
#   sudo ./patch.sh "/path/to/GeoGebra Classic 6.app"
#   ./patch.sh --test               patch a throwaway copy in build/ (no sudo)
#
# Safe to re-run, e.g. after an App Store update replaced the patched files.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
TARGET="/Applications/GeoGebra Classic 6.app"
MODE="apply"
for arg in "$@"; do
  case "$arg" in
    --restore) MODE="restore" ;;
    --test) rm -rf "$HERE/build"; mkdir -p "$HERE/build"; ditto "$TARGET" "$HERE/build/GeoGebra Classic 6.app"; TARGET="$HERE/build/GeoGebra Classic 6.app" ;;
    *) TARGET="$arg" ;;
  esac
done

APP="$TARGET/Contents/Resources/app"
BIN="$TARGET/Contents/MacOS/GeoGebra Classic 6"
[ -f "$APP/main.js" ] && [ -x "$BIN" ] || { echo "GeoGebra Classic 6 not found at: $TARGET"; exit 1; }
[ -w "$APP" ] || { echo "No write access to $TARGET. Run with sudo."; exit 1; }
if pgrep -f "$TARGET/Contents/MacOS/" >/dev/null 2>&1; then echo "Quit GeoGebra first, then run this again."; exit 1; fi

# GeoGebra's own Electron runs the patcher as Node (ELECTRON_RUN_AS_NODE=1).
# A build with Electron's RunAsNode fuse turned off would open GeoGebra
# instead, so read the fuse first. Wire format: a fixed sentinel, then the
# wire version (1), the fuse count, and one byte per fuse; RunAsNode comes
# first: '1' on, '0' off, 'r' removed. A universal binary has one per slice.
run_as_node_fuse() {
  local f="$TARGET/Contents/Frameworks/Electron Framework.framework/Electron Framework" off v b
  [ -f "$f" ] || return 0
  for off in $(LC_ALL=C grep -obUa 'dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX' "$f" | cut -d: -f1); do
    v=$(dd if="$f" bs=1 skip=$((off + 32)) count=1 2>/dev/null | od -An -tu1 | tr -d ' ')
    b=$(dd if="$f" bs=1 skip=$((off + 34)) count=1 2>/dev/null | od -An -tu1 | tr -d ' ')
    [ "$v" = 1 ] && [ "$b" != 49 ] && return 1
  done
  return 0
}
run_as_node_fuse || { echo "This GeoGebra version does not allow GeoSmart's patcher to run (Electron's RunAsNode fuse is off). Nothing was changed. Look for a newer GeoSmart at https://gs.lou15.com"; exit 1; }

# A fresh App Store copy runs in Apple's app sandbox, which stops its Electron
# (run as Node below) from reading the patcher. Re-sign ad hoc first: that
# drops the sandbox, and the changed files need a new signature anyway.
if [ "$MODE" = "apply" ]; then
  codesign --force --deep --sign - "$TARGET" 2>&1 | grep -v "replacing existing signature" || true
fi

# GeoGebra's own Electron runs the patcher as Node, so nothing else is needed.
if [ "$MODE" = "restore" ]; then
  ELECTRON_RUN_AS_NODE=1 "$BIN" "$HERE/patcher/patch.js" restore "$APP"
else
  ELECTRON_RUN_AS_NODE=1 "$BIN" "$HERE/patcher/patch.js" apply "$APP" "$HERE"
fi

# Changed files break Apple's signature, so re-sign ad-hoc. That also drops
# the App Store sandbox (GeoSmart needs the Keychain tool); GeoGebra's own
# settings then live in ~/Library/Application Support/GeoGebra.
codesign --force --deep --sign - "$TARGET" 2>&1 | grep -v "replacing existing signature" || true
codesign --verify --deep "$TARGET" || { echo "Signing GeoGebra failed. This usually means the disk is almost full: free about 1.5 GB and run this again."; exit 1; }
[ "$MODE" = "restore" ] || echo "Done. Open GeoGebra and press Cmd+, to continue with ChatGPT or add an API key."
