#!/usr/bin/env bash
# Build the listener-only web UI and embed it in the APK.
#
# The APK talks to the same FREQ backend and accounts as the website, so the API
# origin has to be baked in at build time. Without it the bundle would ship with
# an empty catalog and no sign-in — the exact "outdated bundled UI" failure this
# script exists to prevent.
#
# Usage:
#   VITE_FREQ_API_BASE=https://your-freq-site ./scripts/sync-android-web-assets.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ASSETS="$ROOT/android/app/src/main/assets/freq-web"

API_BASE="${VITE_FREQ_API_BASE:-${FREQ_API_BASE:-}}"
API_BASE="${API_BASE%/}"

# A local-only build is a supported FREQ configuration (bundled UI + Studio WiFi),
# but it has no accounts or cloud catalog, so it must be asked for explicitly.
# Release builds never set this.
ALLOW_LOCAL_ONLY="${FREQ_ALLOW_LOCAL_ONLY:-0}"

if [[ -z "$API_BASE" && "$ALLOW_LOCAL_ONLY" != "1" ]]; then
  cat >&2 <<'EOF'
error: no FREQ API origin for the Android bundle.

Set VITE_FREQ_API_BASE (or FREQ_API_BASE) to the Cloudflare Pages deployment the
website uses, for example:

  VITE_FREQ_API_BASE=https://<your-project>.pages.dev ./scripts/sync-android-web-assets.sh

On GitHub Actions the workflow reads the repository variable FREQ_API_BASE.
EOF
  exit 1
fi

if [[ -n "$API_BASE" && "$API_BASE" != https://* && "$API_BASE" != http://* ]]; then
  echo "error: FREQ API origin must be an absolute http(s) URL, got: $API_BASE" >&2
  exit 1
fi

if [[ -z "$API_BASE" ]]; then
  echo "warning: building a LOCAL-ONLY listener (no FREQ API). Accounts and the cloud catalog will be unavailable." >&2
fi

rm -rf "$ASSETS"
mkdir -p "$ASSETS"
cd "$ROOT"

VITE_FREQ_CLIENT=listener VITE_FREQ_API_BASE="$API_BASE" npm run build:listener

if [[ ! -f dist/index.html ]]; then
  echo "error: the listener build produced no dist/index.html" >&2
  exit 1
fi

# Fail loudly rather than shipping a bundle that silently lost its backend.
if [[ -n "$API_BASE" ]] && ! grep -rqF "$API_BASE" dist/assets/*.js 2>/dev/null; then
  echo "error: the built bundle does not reference $API_BASE" >&2
  exit 1
fi

cp -r dist/* "$ASSETS/"
printf '%s\n' "$API_BASE" > "$ROOT/android/freq-api-base.txt"
echo "Synced listener build (API: $API_BASE) to $ASSETS"
