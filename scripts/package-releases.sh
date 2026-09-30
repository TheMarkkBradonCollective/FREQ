#!/usr/bin/env bash
# Build and copy installable artifacts into releases/ with stable filenames.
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
APK_VER="$(grep versionName "$ROOT/android/app/build.gradle.kts" | sed -E 's/.*"([^"]+)".*/\1/')"

mkdir -p "$RELEASES"
SIGNED_APK="$ROOT/android/app/build/outputs/apk/release/app-release.apk"
if [[ ! -f "$SIGNED_APK" ]]; then
  echo "Missing signed release APK at $SIGNED_APK" >&2
  exit 1
fi
cp "$SIGNED_APK" "$RELEASES/FREQ-Listener-${APK_VER}.apk"
cp "$DESKTOP/release/FREQ-${VER}-win-x64.exe" "$RELEASES/FREQ-Studio-${VER}-Setup.exe"
cp "$DESKTOP/release/FREQ-${VER}-Portable.exe" "$RELEASES/FREQ-Studio-${VER}-Portable.exe"
cp "$DESKTOP/release/FREQ-DJ-Studio-${VER}-win-x64.exe" "$RELEASES/FREQ-DJ-Studio-${VER}-Setup.exe"
cp "$DESKTOP/release/FREQ-DJ-Studio-${VER}-Portable.exe" "$RELEASES/FREQ-DJ-Studio-${VER}-Portable.exe"

echo "Packaged into $RELEASES (Studio/DJ ${VER}, Listener ${APK_VER})"
