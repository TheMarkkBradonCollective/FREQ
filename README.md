# FREQ — Own the air

Live radio for DJs and listeners: **website** (listen, accounts, billing), **FREQ Host Studio**, **FREQ DJ Studio**, **FREQ Sound Studio**, **FREQ Video Studio**, **FREQ Producer Studio**, and **FREQ Listener** (Android).

**Platform split:** The website is for **public listening**, accounts, billing, monetization, stream settings, and **platform staff** (support → founder — see [docs/STAFF.md](docs/STAFF.md)). **FREQ Host Studio** is the Windows app for the show. **DJ Studio**, **Sound Studio**, and **Video Studio** are separate apps: two decks by default (up to four, or follow a plugged-in controller); Sound Studio is the live mix; Video Studio is Preview and Live, with a scene spot for each source tab. **Pop out** opens the current tab on a second display. WiFi **GO LIVE** needs no FREQ account. See [desktop/README.md](desktop/README.md).

## Run locally (WiFi)

**Prerequisites:** Node.js 22+

```bash
npm install
npm run share
```

Open `http://localhost:3000`. Other devices on the same WiFi use the **Network** URL from the terminal (e.g. `http://192.168.1.20:3000`).

**Accounts (optional):** Copy [.env.example](.env.example) to `.env.local`, set Supabase keys, and run the database script once — [docs/SUPABASE.md](docs/SUPABASE.md) · [`supabase/complete-schema.sql`](supabase/complete-schema.sql).

FREQ Host Studio also serves listeners on the LAN (see the WiFi bar in the app, usually port **8787**).

## Database (new Supabase project)

1. Create a project at [supabase.com](https://supabase.com).
2. **SQL Editor** → run [`supabase/complete-schema.sql`](supabase/complete-schema.sql) (single file — profiles, stream, billing, staff, RLS, sign-up trigger).
3. Configure Auth URLs and `VITE_SUPABASE_*` on Vercel — [docs/SUPABASE.md](docs/SUPABASE.md).

## Downloads

**[GitHub Releases (latest)](https://github.com/TheMarkkBradonCollective/FREQ/releases/latest)** — **1.0.0** is the first release. One version ships **everything** ([v1.0.0 notes](docs/RELEASE-v1.0.0.md)). Cut it with **Actions → Release all (full platform)** ([docs/RELEASE-PROCESS.md](docs/RELEASE-PROCESS.md)).

| Artifact | Description |
| --- | --- |
| `FREQ-{version}.apk` | Android app (bundled FREQ UI) |
| `FREQ-Host-Studio-{version}-Setup.exe` / `-Portable.exe` | FREQ Host Studio |
| `FREQ-DJ-Studio-{version}-Setup.exe` / `-Portable.exe` | FREQ DJ Studio |
| `FREQ-Video-Studio-{version}-Setup.exe` / `-Portable.exe` | FREQ Video Studio |
| `FREQ-Sound-Studio-{version}-Setup.exe` / `-Portable.exe` | FREQ Sound Studio |
| `FREQ-Broadcast-Studio-{version}-Setup.exe` / `-Portable.exe` | FREQ Broadcast Studio |
| `FREQ-Digital-Studio-{version}-Setup.exe` / `-Portable.exe` | FREQ Digital Studio |
| `FREQ-Producer-Studio-{version}-Setup.exe` / `-Portable.exe` | FREQ Producer Studio |
| `FREQ-Moderation-Studio-{version}-Setup.exe` / `-Portable.exe` | FREQ Moderation Studio |

**1.0.0** ships `FREQ-1.0.0.apk` and the Host Studio, DJ Studio, Video Studio, Sound Studio, Broadcast Studio, Digital Studio, Producer Studio, and Moderation Studio installers together.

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
