#!/usr/bin/env bash
# Build and copy full platform artifacts into releases/ (one version everywhere).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
RELEASES="$ROOT/releases"
DESKTOP="$ROOT/desktop"

cd "$ROOT"
"$ROOT/scripts/sync-android-web-assets.sh"
(cd "$ROOT/android" && ./gradlew assembleRelease --no-daemon)

cd "$DESKTOP"
npm run dist:win
npm run dist:dj:win

VER="$(node -p "require('./package.json').version")"
APK_NAME="$("$ROOT/scripts/release-apk-filename.sh" "$VER")"

mkdir -p "$RELEASES"
SIGNED_APK="$ROOT/android/app/build/outputs/apk/release/app-release.apk"
if [[ ! -f "$SIGNED_APK" ]]; then
  echo "Missing signed release APK at $SIGNED_APK" >&2
  exit 1
fi
cp "$SIGNED_APK" "$RELEASES/$APK_NAME"
cp "$DESKTOP/release/FREQ-Studio-${VER}-Setup.exe" "$RELEASES/"
cp "$DESKTOP/release/FREQ-Studio-${VER}-Portable.exe" "$RELEASES/"
cp "$DESKTOP/release/FREQ-DJ-Studio-${VER}-Setup.exe" "$RELEASES/"
cp "$DESKTOP/release/FREQ-DJ-Studio-${VER}-Portable.exe" "$RELEASES/"

echo "Packaged FREQ ${VER} into $RELEASES"
