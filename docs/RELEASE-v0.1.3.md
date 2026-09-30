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

| File | App |
| --- | --- |
| `FREQ-Listener-0.1.8.apk` | Android listener |
| `FREQ-Studio-0.1.3-Setup.exe` | FREQ Studio installer |
| `FREQ-Studio-0.1.3-Portable.exe` | FREQ Studio portable |
| `FREQ-DJ-Studio-0.1.3-Setup.exe` | FREQ DJ Studio installer |
| `FREQ-DJ-Studio-0.1.3-Portable.exe` | FREQ DJ Studio portable |

All five files are on [GitHub Release v0.1.3](https://github.com/TheMarkkBradonCollective/FREQ/releases/tag/v0.1.3) and under `releases/` on `main`.

Future releases: **Actions → Release all** ([RELEASE-PROCESS.md](./RELEASE-PROCESS.md)).

See [CHANNELS.md](./CHANNELS.md) for local WiFi vs public website behavior.
