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
npm run dist:video:win
npm run dist:production:win
npm run dist:broadcast:win
npm run dist:digital:win
npm run dist:producer:win
npm run dist:moderator:win

VER="$(node -p "require('./package.json').version")"
APK_NAME="$("$ROOT/scripts/release-apk-filename.sh" "$VER")"

mkdir -p "$RELEASES"
SIGNED_APK="$ROOT/android/app/build/outputs/apk/release/app-release.apk"
if [[ ! -f "$SIGNED_APK" ]]; then
  echo "Missing signed release APK at $SIGNED_APK" >&2
  exit 1
fi
cp "$SIGNED_APK" "$RELEASES/$APK_NAME"
for name in \
  "FREQ-Host-${VER}-Setup.exe" \
  "FREQ-Host-${VER}-Portable.exe" \
  "FREQ-DJ-Studio-${VER}-Setup.exe" \
  "FREQ-DJ-Studio-${VER}-Portable.exe" \
  "FREQ-Video-Studio-${VER}-Setup.exe" \
  "FREQ-Video-Studio-${VER}-Portable.exe" \
  "FREQ-Production-${VER}-Setup.exe" \
  "FREQ-Production-${VER}-Portable.exe" \
  "FREQ-Broadcast-${VER}-Setup.exe" \
  "FREQ-Broadcast-${VER}-Portable.exe" \
  "FREQ-Digital-${VER}-Setup.exe" \
  "FREQ-Digital-${VER}-Portable.exe" \
  "FREQ-Show-Production-${VER}-Setup.exe" \
  "FREQ-Show-Production-${VER}-Portable.exe" \
  "FREQ-Moderator-${VER}-Setup.exe" \
  "FREQ-Moderator-${VER}-Portable.exe"
do
  cp "$DESKTOP/release/$name" "$RELEASES/"
done

echo "Packaged FREQ ${VER} into $RELEASES"
