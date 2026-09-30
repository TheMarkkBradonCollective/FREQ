#!/usr/bin/env bash
# Bump FREQ Studio/DJ (desktop) and Listener (Android) versions in repo files.
# Usage: ./scripts/bump-versions.sh <studio_version> <listener_version> <android_version_code>
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
STUDIO="${1:?studio semver e.g. 0.1.4}"
LISTENER="${2:?listener semver e.g. 0.1.9}"
VCODE="${3:?android versionCode integer e.g. 10}"

DESKTOP_PKG="$ROOT/desktop/package.json"
GRADLE="$ROOT/android/app/build.gradle.kts"

if ! [[ "$VCODE" =~ ^[0-9]+$ ]]; then
  echo "versionCode must be an integer" >&2
  exit 1
fi

node -e "
const fs = require('fs');
const p = '$DESKTOP_PKG';
const j = JSON.parse(fs.readFileSync(p, 'utf8'));
j.version = '$STUDIO';
fs.writeFileSync(p, JSON.stringify(j, null, 2) + '\n');
"

# Keep package-lock in sync with desktop/package.json
if [[ -f "$ROOT/desktop/package-lock.json" ]]; then
  node -e "
const fs = require('fs');
const p = '$ROOT/desktop/package-lock.json';
const j = JSON.parse(fs.readFileSync(p, 'utf8'));
j.version = '$STUDIO';
if (j.packages && j.packages['']) j.packages[''].version = '$STUDIO';
fs.writeFileSync(p, JSON.stringify(j, null, 2) + '\n');
"
fi

sed -i "s/versionCode = [0-9]*/versionCode = $VCODE/" "$GRADLE"
sed -i "s/versionName = \"[^\"]*\"/versionName = \"$LISTENER\"/" "$GRADLE"

echo "Studio/DJ -> $STUDIO (desktop/package.json)"
echo "Listener  -> $LISTENER (versionCode $VCODE)"
