#!/usr/bin/env bash
# Bump one FREQ platform version everywhere (Studio, DJ, Android APK, release filenames).
# Usage: ./scripts/bump-versions.sh <semver> <android_version_code>
# Example: ./scripts/bump-versions.sh 0.1.4 11
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="${1:?semver e.g. 0.1.4}"
VCODE="${2:?android versionCode integer e.g. 11}"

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
j.version = '$VERSION';
fs.writeFileSync(p, JSON.stringify(j, null, 2) + '\n');
"

if [[ -f "$ROOT/desktop/package-lock.json" ]]; then
  node -e "
const fs = require('fs');
const p = '$ROOT/desktop/package-lock.json';
const j = JSON.parse(fs.readFileSync(p, 'utf8'));
j.version = '$VERSION';
if (j.packages && j.packages['']) j.packages[''].version = '$VERSION';
fs.writeFileSync(p, JSON.stringify(j, null, 2) + '\n');
"
fi

sed -i "s/versionCode = [0-9]*/versionCode = $VCODE/" "$GRADLE"
sed -i "s/versionName = \"[^\"]*\"/versionName = \"$VERSION\"/" "$GRADLE"

echo "FREQ platform version -> $VERSION (desktop + Android versionName, versionCode $VCODE)"
