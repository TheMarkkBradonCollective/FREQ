# FREQ — Own the air

Live radio for DJs and listeners: **website** (listen, accounts, billing), **FREQ Studio** (Windows host — DJ, Production, Video), **FREQ DJ Studio**, and **FREQ Listener** (Android).

**Platform split:** The website is for **public listening**, accounts, billing, monetization, stream settings, and **platform staff** (support → founder — see [docs/STAFF.md](docs/STAFF.md)). **FREQ Studio** is the Windows app for hosts. **DJ**, **Production**, and **Video** are separate screens: two decks by default (up to four, or follow a plugged-in controller); production is the live show; video is an OBS-style mixer (Sources and Scenes). **Prod monitor** / **Video monitor** for a second display. WiFi **GO LIVE** needs no FREQ account. See [desktop/README.md](desktop/README.md).

## Run locally (WiFi)

**Prerequisites:** Node.js 22+

```bash
npm install
npm run share
```

Open `http://localhost:3000`. Other devices on the same WiFi use the **Network** URL from the terminal (e.g. `http://192.168.1.20:3000`).

**Accounts (optional):** Copy [.env.example](.env.example) to `.env.local`, set Supabase keys, and run the database script once — [docs/SUPABASE.md](docs/SUPABASE.md) · [`supabase/complete-schema.sql`](supabase/complete-schema.sql).

FREQ Studio on Windows also serves listeners on the LAN (see the WiFi bar in the app, usually port **8787**).

## Database (new Supabase project)

1. Create a project at [supabase.com](https://supabase.com).
2. **SQL Editor** → run [`supabase/complete-schema.sql`](supabase/complete-schema.sql) (single file — profiles, stream, billing, staff, RLS, sign-up trigger).
3. Configure Auth URLs and `VITE_SUPABASE_*` on Vercel — [docs/SUPABASE.md](docs/SUPABASE.md).

## Downloads

**[GitHub Releases (latest)](https://github.com/TheMarkkBradonCollective/FREQ/releases/latest)** — one version ships **everything** ([v0.1.4 notes](docs/RELEASE-v0.1.4.md)). Cut the next drop with **Actions → Release all (full platform)** ([docs/RELEASE-PROCESS.md](docs/RELEASE-PROCESS.md)).

| Artifact | Description |
| --- | --- |
| `FREQ-{version}.apk` | Android app (bundled FREQ UI) |
| `FREQ-Host-{version}-Setup.exe` / `-Portable.exe` | FREQ Host |
| `FREQ-DJ-Studio-{version}-Setup.exe` / `-Portable.exe` | FREQ DJ Studio |
| `FREQ-Video-Studio-{version}-Setup.exe` / `-Portable.exe` | FREQ Video Studio |
| `FREQ-Production-{version}-Setup.exe` / `-Portable.exe` | FREQ Production |
| `FREQ-Broadcast-{version}-Setup.exe` / `-Portable.exe` | FREQ Broadcast |
| `FREQ-Digital-{version}-Setup.exe` / `-Portable.exe` | FREQ Digital |
| `FREQ-Show-Production-{version}-Setup.exe` / `-Portable.exe` | FREQ Show Production |
| `FREQ-Moderator-{version}-Setup.exe` / `-Portable.exe` | FREQ Moderation |

Example for **0.1.4**: `FREQ-0.1.4.apk` plus Host, DJ, Video, and Production installers on [v0.1.4](https://github.com/TheMarkkBradonCollective/FREQ/releases/tag/v0.1.4). Broadcast, Digital, Show Production, and Moderation build with the same release script.

### Build Studio (Windows)

```bash
cd desktop && npm ci && npm --prefix .. ci
npm run dist:win
npm run dist:dj:win
npm run dist:video:win
npm run dist:production:win
```

### Build Listener APK

```bash
./scripts/sync-android-web-assets.sh
cd android && ./gradlew assembleRelease
```

Details: [android/README.md](android/README.md).

## Docs

| Topic | File |
| --- | --- |
| Supabase + Vercel | [docs/SUPABASE.md](docs/SUPABASE.md) |
| Staff roles | [docs/STAFF.md](docs/STAFF.md) |
| SQL bootstrap | [supabase/complete-schema.sql](supabase/complete-schema.sql) |
| Studio / DJ / Video | [desktop/README.md](desktop/README.md) |
| Android listener | [android/README.md](android/README.md) |
| **Ship all artifacts** | [docs/RELEASE-PROCESS.md](docs/RELEASE-PROCESS.md) |
