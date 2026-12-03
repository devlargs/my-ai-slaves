#!/bin/bash
# Installs (or updates) My AI Slaves on macOS without the
# '"My AI Slaves" Not Opened / Apple could not verify…' dialog.
#
#   curl -fsSL https://github.com/devlargs/my-ai-slaves/releases/latest/download/install-mac.sh | bash
#
# That URL is this file as attached to the latest release by release.yml (built from the
# release's own commit), never main's copy, so a change on main reaches installs only once
# it ships in a release.
#
# The app isn't notarized (no Apple Developer ID), and macOS only blocks it when the
# DMG carries the com.apple.quarantine flag a browser adds to every download. curl
# adds none, so this downloads the latest release's DMG for this Mac's chip, checks it
# against the sha256 GitHub publishes for it, copies the app into /Applications and
# opens it. That sha256 is GitHub's asset digest, not a signature: it proves the download is
# the file the release lists, not that the release is genuine (whoever can replace an asset
# sets its digest too). The in-app updater also checks each later update's Ed25519 .sig.
set -euo pipefail

# Copies $SRC to $DEST. Next to the old app first, then swapped in, so a failed copy or move
# leaves the old one in place. Every step checks its own status: this runs as an `if` condition,
# where bash turns `set -e` off for every command inside it.
install_app() {
  local sudo="$1"
  # an earlier attempt that couldn't put the old app back left it as .old: restore it, never delete it
  if [ ! -e "$DEST" ] && [ -e "$DEST.old" ]; then $sudo mv "$DEST.old" "$DEST" || return 1; fi
  $sudo rm -rf "$DEST.new" "$DEST.old" || return 1
  if ! $sudo ditto "$SRC" "$DEST.new"; then $sudo rm -rf "$DEST.new" 2>/dev/null; return 1; fi
  if [ -e "$DEST" ]; then
    if ! $sudo mv "$DEST" "$DEST.old"; then $sudo rm -rf "$DEST.new" 2>/dev/null; return 1; fi
  fi
  if ! $sudo mv "$DEST.new" "$DEST"; then
    [ -e "$DEST.old" ] && $sudo mv "$DEST.old" "$DEST" 2>/dev/null
    $sudo rm -rf "$DEST.new" 2>/dev/null
    return 1
  fi
  $sudo rm -rf "$DEST.old" 2>/dev/null || true
  $sudo xattr -dr com.apple.quarantine "$DEST" 2>/dev/null || true
}

# Tries as this user, then with sudo (a non-admin account can't write /Applications)
install_or_sudo() {
  if install_app ""; then return 0; fi
  echo "$INSTALL_DIR needs an administrator password:"
  install_app "sudo" || fail "could not install into $INSTALL_DIR; the previous app (if any) was left as it was"
  sudo chown -R "$(id -un)" "$DEST" || fail "installed, but could not make $DEST yours"
}

fail() { echo "Error: $*" >&2; exit 1; }

# Everything runs from main, called on the last line: with `curl … | bash`, bash has then read
# the whole script before any command runs, so nothing can swallow the rest of it from stdin.
main() {

REPO="devlargs/my-ai-slaves"
APP_NAME="My AI Slaves"
# MY_AI_SLAVES_INSTALL_DIR installs somewhere else (a test copy) and leaves a running app alone
INSTALL_DIR="${MY_AI_SLAVES_INSTALL_DIR:-/Applications}"
DEST="$INSTALL_DIR/$APP_NAME.app"

[ "$(uname -s)" = "Darwin" ] || fail "this installer is for macOS (on Windows, run My-AI-Slaves-Setup.exe)"

# hw.optional.arm64 is 1 on Apple Silicon even when this shell runs under Rosetta
if [ "$(sysctl -in hw.optional.arm64 2>/dev/null)" = "1" ]; then ARCH="arm64"; else ARCH="x64"; fi
ASSET="My-AI-Slaves-$ARCH.dmg"

echo "Looking up the latest release…"
RELEASE_JSON="$(curl -fsSL -H "Accept: application/vnd.github+json" "https://api.github.com/repos/$REPO/releases/latest")" \
  || fail "could not read the latest release from GitHub"

# JSON through JavaScript for Automation: built into every macOS, unlike jq or python3
read_asset() {
  local js
  js="$(mktemp -t my-ai-slaves-json)"
  cat >"$js" <<'JS'
function run(argv) {
  const release = JSON.parse(argv[2]);
  const asset = (release.assets || []).find((a) => a.name === argv[0]);
  if (argv[1] === "tag") return release.tag_name || "";
  if (!asset) return "";
  if (argv[1] === "url") return asset.browser_download_url || "";
  const m = /^sha256:([0-9a-f]{64})$/i.exec(asset.digest || "");
  return m ? m[1].toLowerCase() : "";
}
JS
  /usr/bin/osascript -l JavaScript "$js" "$ASSET" "$1" "$RELEASE_JSON"
  rm -f "$js"
}

URL="$(read_asset url)"
SHA="$(read_asset sha)"
TAG="$(read_asset tag)"
[ -n "$URL" ] || fail "the latest release has no $ASSET"
[ -n "$SHA" ] || fail "GitHub published no sha256 for $ASSET, so it can't be checked"

WORK="$(mktemp -d -t my-ai-slaves-install)"
MNT="$WORK/mnt"
cleanup() {
  [ -d "$MNT" ] && hdiutil detach "$MNT" -quiet 2>/dev/null || true
  rm -rf "$WORK"
}
trap cleanup EXIT

echo "Downloading $ASSET (${TAG})…"
curl -fL --progress-bar -o "$WORK/$ASSET" "$URL" || fail "download failed"
ACTUAL="$(shasum -a 256 "$WORK/$ASSET" | awk '{print $1}')"
[ "$ACTUAL" = "$SHA" ] || fail "sha256 mismatch (expected $SHA, got $ACTUAL); nothing was installed"

mkdir -p "$MNT"
hdiutil attach "$WORK/$ASSET" -nobrowse -noautoopen -quiet -mountpoint "$MNT" || fail "could not open the DMG"
SRC="$(find "$MNT" -maxdepth 1 -name '*.app' -type d -print -quit)"
[ -n "$SRC" ] || fail "no app found in the DMG"

if [ -z "${MY_AI_SLAVES_INSTALL_DIR:-}" ] && pgrep -xq "$APP_NAME"; then
  echo "Quitting the running ${APP_NAME}…"
  osascript -e "tell application \"$APP_NAME\" to quit" >/dev/null 2>&1 || true
  for _ in $(seq 1 40); do pgrep -xq "$APP_NAME" || break; sleep 0.5; done
fi

echo "Installing into ${INSTALL_DIR}…"
install_or_sudo
echo "Installed $APP_NAME $TAG ($ARCH)."
[ -n "${MY_AI_SLAVES_INSTALL_DIR:-}" ] || open "$DEST"
}

# MY_AI_SLAVES_INSTALL_LIB=1 only defines the functions (the tests source it to run install_or_sudo)
[ -n "${MY_AI_SLAVES_INSTALL_LIB:-}" ] || main "$@"
