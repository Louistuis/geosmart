#!/bin/bash
# GeoSmart setup for macOS: adds AI (Claude, ChatGPT or Gemini) to your installed GeoGebra Classic 6.
#
#   Install:    curl -fsSL https://gs.lou15.com | bash
#   Uninstall:  curl -fsSL https://gs.lou15.com/uninstall | bash
#
# Downloads one pinned release from github.com/Louistuis/geosmart, checks its
# sha256, then runs its patch.sh with sudo (your Mac password is needed to
# change the app). gs.lou15.com fills in the version and checksum when it
# serves this script. Everything sits inside main() so a partly downloaded
# script never runs.

main() {
  set -euo pipefail
  local MODE=install
  local VERSION='@GEOSMART_VERSION@'
  local SHA256='@GEOSMART_SHA256_MACOS@'
  local APP="/Applications/GeoGebra Classic 6.app"
  local ZIP="https://github.com/Louistuis/geosmart/releases/download/v$VERSION/GeoSmart-macOS.zip"
  local P=$'\033[38;2;101;87;210m' R=$'\033[31m' B=$'\033[1m' D=$'\033[2m' N=$'\033[0m'
  [ -t 1 ] || { P=; R=; B=; D=; N=; }
  step() { printf '%s●%s %s\n' "$P" "$N" "$*"; }
  fail() { printf '%s✕%s %s\n' "$R" "$N" "$*" >&2; exit 1; }
  running() { pgrep -f "$APP/Contents/MacOS/GeoGebra Classic 6\$" >/dev/null 2>&1; }
  sha256() { { shasum -a 256 "$1" 2>/dev/null || openssl dgst -sha256 -r "$1"; } | awk '{print $1}'; }

  printf '\n%sGeoSmart%s %s· AI inside GeoGebra%s\n\n' "$B" "$N" "$D" "$N"
  [ "$(uname -s)" = Darwin ] || fail "This is the macOS setup. On Windows, open PowerShell and run:  irm https://gs.lou15.com | iex"
  [[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.]+)?$ && "$SHA256" =~ ^[0-9a-f]{64}$ ]] \
    || fail "This copy of the setup script has no pinned release. Run:  curl -fsSL https://gs.lou15.com | bash"
  [ -d "$APP" ] || fail "GeoGebra Classic 6 is not in Applications. Install it first: https://apps.apple.com/app/geogebra-classic-6/id1182481622"

  # Re-signing writes a temporary copy of GeoGebra's ~360 MB Electron framework,
  # and a full disk makes codesign fail with a vague "internal error".
  local FREE_MB; FREE_MB=$(df -m /Applications | awk 'NR==2 {print $4}')
  [ "${FREE_MB:-0}" -ge 1500 ] || fail "Only ${FREE_MB:-?} MB free on this Mac. Free up about 1.5 GB, then run this again."

  if running; then
    step "GeoGebra is open and has to close first. If it has unsaved work it will ask you to save."
    printf '  Press Return to close it, or Ctrl+C to stop. '
    read -r _ </dev/tty || true
    osascript -e 'tell application "GeoGebra Classic 6" to quit' >/dev/null 2>&1 || true
    local i; for i in $(seq 1 180); do running || break; sleep 1; done
    running && fail "GeoGebra is still open. Close it, then run this again."
  fi

  local TMP; TMP="$(mktemp -d)"
  trap "rm -rf '$TMP'" EXIT
  step "Downloading GeoSmart $VERSION"
  curl -fsSL "$ZIP" -o "$TMP/geosmart.zip" || fail "Download failed. Check your connection and try again."
  local GOT; GOT="$(sha256 "$TMP/geosmart.zip")"
  [ "$GOT" = "$SHA256" ] || fail "The download is not the GeoSmart $VERSION release (sha256 $GOT). Nothing was changed. Try again later."
  ditto -x -k "$TMP/geosmart.zip" "$TMP"
  cd "$TMP/GeoSmart"
  [ "$(cat VERSION 2>/dev/null)" = "$VERSION" ] || fail "The download is not the GeoSmart $VERSION release. Nothing was changed."
  if sudo -n true 2>/dev/null; then
    step "Version $(cat VERSION). Changing GeoGebra."
  else
    step "Version $(cat VERSION). Enter your Mac password when sudo asks (nothing shows while you type)."
  fi
  if [ "$MODE" = uninstall ]; then
    sudo ./patch.sh --restore </dev/tty
    printf '\n%s✓%s GeoSmart removed. GeoGebra is back to its original files.\n\n' "$P" "$N"
  else
    sudo ./patch.sh </dev/tty
    printf '\n%s✓%s GeoSmart is installed. Opening GeoGebra.\n' "$P" "$N"
    printf '  In GeoGebra, press Cmd+, to continue with ChatGPT or add a Claude, OpenAI or Gemini key.\n'
    printf '  %sAfter a GeoGebra update, run this again.%s\n\n' "$D" "$N"
    open -a "GeoGebra Classic 6" || true
  fi
}

main "$@"
