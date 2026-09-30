## FREQ Studio / DJ 0.1.3 · Listener 0.1.8

Major host update: separate **DJ**, **Production**, and **Video** screens, two-deck default with optional four decks, and an OBS-style video mixer.

### Studio / DJ 0.1.3

- **DJ screen:** Two decks by default; **Add deck** up to four; controller-aware deck count when hardware is plugged in
- **Production screen:** On-air cards, show controls, set list, stream input, mic and master
- **Video screen:** Program preview, **Sources** (camera + display capture), **Scenes** (layering like OBS/Streamlabs)
- **Prod monitor** / **Video monitor** for a second display; WiFi **GO LIVE** still needs no FREQ account
- All video/branding features unlocked in this build (activation tiers may come later in the `.exe`)

### Listener 0.1.8

- Bundled listener UI rebuilt from the same web app (no premium paywall on video badges)
- Same APK loader fixes as 0.1.7 (`freq-web` assets served from the package)

### Website (main, after v0.1.3 tag)

- **Staff console** and roles (support → founder) when `supabase/complete-schema.sql` is applied — [STAFF.md](./STAFF.md)
- Single database bootstrap: [supabase/complete-schema.sql](../supabase/complete-schema.sql)

### Downloads

| File | App | On GitHub Release v0.1.3? |
| --- | --- | --- |
| `FREQ-Listener-0.1.8.apk` | Android listener | **Yes** |
| `FREQ-Studio-0.1.3-Setup.exe` | FREQ Studio installer | **No** — build on Windows (see below) |
| `FREQ-Studio-0.1.3-Portable.exe` | FREQ Studio portable | **No** |
| `FREQ-DJ-Studio-0.1.3-Setup.exe` | FREQ DJ Studio installer | **No** |
| `FREQ-DJ-Studio-0.1.3-Portable.exe` | FREQ DJ Studio portable | **No** |

The release page lists only the **APK** today because Studio/DJ are **Electron Windows** builds. They were not produced on Linux cloud agents, and automatic Windows CI has been failing with **Actions startup_failure** until Actions are enabled and a workflow run succeeds.

**Attach the four `.exe` files to v0.1.3:**

1. Repo **Settings → Actions → General** → allow Actions and **Read and write** workflow permissions.
2. **Actions → “Release — build Windows installers and attach to GitHub Release” → Run workflow** → tag `v0.1.3`.

Or on a Windows PC:

```bash
cd desktop && npm ci && npm --prefix .. ci
npm run dist:win && npm run dist:dj:win
```

Upload `desktop/release/*.exe` to the v0.1.3 release (or copy into `releases/` on `main`).

Listener APK: `./scripts/sync-android-web-assets.sh` and `./gradlew assembleRelease` in `android/`.

See [CHANNELS.md](./CHANNELS.md) for local WiFi vs public website behavior.
