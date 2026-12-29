#!/usr/bin/env bash
# Build the installable Chromebook app package (FREQ Studio for Chromebook).
# The live app installs from https://<site>/desk as a PWA; this zip carries the
# same built shell (page, manifest, service worker and icons) for release
# archives and offline inspection.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT_DIR="${1:-$ROOT/releases}"
VER=$(node -p "require('$ROOT/desktop/package.json').version")
NAME="FREQ-Chromebook-${VER}.zip"

cd "$ROOT"
npm run build

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
cp -r dist/. "$STAGE/"
cat > "$STAGE/INSTALL-CHROMEBOOK.txt" <<EOF
FREQ Studio for Chromebook ${VER}
=================================

Install on ChromeOS (Chrome):
1. Open https://freq.themarkkbrandoncollective.workers.dev/desk
2. Press "Install FREQ Studio for Chromebook" on the desk page, or use
   Chrome menu > Cast, save and share > Install page as app.
3. Confirm. The app opens in its own window with its own shelf icon.

This folder is the same built web app the site serves for /desk:
index.html, assets/, icons/, manifest.webmanifest, sw.js and offline.html.
The manifest uses display: standalone and starts at ./desk.
EOF

mkdir -p "$OUT_DIR"
rm -f "$OUT_DIR/$NAME" "$OUT_DIR/$NAME.sha256"
(cd "$STAGE" && zip -qr "$OUT_DIR/$NAME" .)
(cd "$OUT_DIR" && sha256sum "$NAME" > "$NAME.sha256")
echo "Packaged $OUT_DIR/$NAME"
