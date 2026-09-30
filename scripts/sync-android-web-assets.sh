#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ASSETS="$ROOT/android/app/src/main/assets/freq-web"
rm -rf "$ASSETS"
mkdir -p "$ASSETS"
cd "$ROOT"
npm run build:listener
cp -r dist/* "$ASSETS/"
echo "Synced web build to $ASSETS"
