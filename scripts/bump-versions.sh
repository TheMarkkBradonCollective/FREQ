#!/usr/bin/env bash
# Bump one FREQ platform version everywhere (web, Studio, Android APK, release filenames).
# Usage: ./scripts/bump-versions.sh <semver> <android_version_code>
# Example: ./scripts/bump-versions.sh 1.0.0 12
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="${1:?semver e.g. 1.0.0}"
VCODE="${2:?android versionCode integer e.g. 12}"

# Use paths relative to the repo root so the script also runs in Git Bash on Windows.
cd "$ROOT"
GRADLE="android/app/build.gradle.kts"

if ! [[ "$VCODE" =~ ^[0-9]+$ ]]; then
  echo "versionCode must be an integer" >&2
  exit 1
fi

for PKG in package.json package-lock.json desktop/package.json desktop/package-lock.json; do
  if [[ -f "$PKG" ]]; then
    node -e "
const fs = require('fs');
const p = '$PKG';
const j = JSON.parse(fs.readFileSync(p, 'utf8'));
j.version = '$VERSION';
if (p.endsWith('package-lock.json') && j.packages && j.packages['']) j.packages[''].version = '$VERSION';
fs.writeFileSync(p, JSON.stringify(j, null, 2) + '\n');
"
  fi
done

sed -i "s/versionCode = [0-9]*/versionCode = $VCODE/" "$GRADLE"
sed -i "s/versionName = \"[^\"]*\"/versionName = \"$VERSION\"/" "$GRADLE"

# Keep the Studio download links on the release being built.
DOWNLOAD_FILES=(
  "shared/hosting.ts"
  "android/app/src/main/java/com/tmbcworks/freq/listener/HostingRules.kt"
  "android/app/src/test/java/com/tmbcworks/freq/listener/HostingRulesTest.kt"
  "android/app/src/test/java/com/tmbcworks/freq/listener/ListenerShellRulesTest.kt"
)
for FILE in "${DOWNLOAD_FILES[@]}"; do
  if [[ -f "$FILE" ]]; then
    sed -i -E "s/FREQ-Studio-[0-9]+(\.[0-9]+)*-Setup\.exe/FREQ-Studio-$VERSION-Setup.exe/g; s#/download/v[0-9]+(\.[0-9]+)*/#/download/v$VERSION/#g" "$FILE"
  fi
done

# Keep the release version snapshot test aligned with the new version.
if [[ -f "shared/version.test.ts" ]]; then
  sed -i -E "s/release version [0-9]+(\.[0-9]+)+/release version $VERSION/g; s/'[0-9]+(\.[0-9]+)+'/'$VERSION'/g; s/assert\.equal\(versionCode, [0-9]+,/assert.equal(versionCode, $VCODE,/g; s#docs/RELEASE-v[0-9]+(\.[0-9]+)+\.md#docs/RELEASE-v$VERSION.md#g" "shared/version.test.ts"
fi

echo "FREQ platform version -> $VERSION (web + desktop + Android versionName, versionCode $VCODE)"
