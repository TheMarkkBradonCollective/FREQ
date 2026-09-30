#!/usr/bin/env bash
# APK asset name for GitHub Releases and releases/ (no separate listener semver).
# Usage: ./scripts/release-apk-filename.sh [version]
# Default version: read from android/app/build.gradle.kts versionName
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [[ -n "${1:-}" ]]; then
  VER="$1"
else
  VER=$(grep -E 'versionName = ' "$ROOT/android/app/build.gradle.kts" | sed 's/.*"\(.*\)".*/\1/')
fi
echo "FREQ-${VER}.apk"
