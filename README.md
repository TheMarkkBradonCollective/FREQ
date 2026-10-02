# FREQ — Own the air

Live radio for DJs and listeners: **website** (listen, accounts, billing), **FREQ Studio** (Windows), and **FREQ Listener** (Android).

**Platform split:** The website is for **public listening**, accounts, billing, monetization, stream settings, and **platform staff** (support → founder — see [docs/STAFF.md](docs/STAFF.md)). **FREQ Studio** is one Windows app. Sign in on Station as Producer, Host, DJ, Sound, Video, Broadcast, Digital, or Moderation. The producer opens the station; everyone else joins with the station ID and connect key. Sound is the mix desk. Video is Preview, then Transition. **Pop out** follows the open tab. See [desktop/README.md](desktop/README.md).

## Run locally (WiFi)

**Prerequisites:** Node.js 22+

```bash
npm install
npm run share
```

Open `http://localhost:3000`. Other devices on the same WiFi use the **Network** URL from the terminal (e.g. `http://192.168.1.20:3000`).

**Accounts (optional):** Copy [.env.example](.env.example) to `.env.local`, set Supabase keys, and run the database script once — [docs/SUPABASE.md](docs/SUPABASE.md) · [`supabase/complete-schema.sql`](supabase/complete-schema.sql).

FREQ Studio serves listeners on the LAN when the producer starts the station (WiFi bar, usually port **8787**).

## Database (new Supabase project)

1. Create a project at [supabase.com](https://supabase.com).
2. **SQL Editor** → run [`supabase/complete-schema.sql`](supabase/complete-schema.sql) (single file — profiles, stream, billing, staff, RLS, sign-up trigger).
3. Configure Auth URLs and `VITE_SUPABASE_*` on Vercel — [docs/SUPABASE.md](docs/SUPABASE.md).

## Downloads

**[GitHub Releases (latest)](https://github.com/TheMarkkBradonCollective/FREQ/releases/latest)** — **1.2.0** is the current release. One version ships **everything** ([v1.2.0 notes](docs/RELEASE-v1.2.0.md)). Cut it with **Actions → Release all (full platform)** ([docs/RELEASE-PROCESS.md](docs/RELEASE-PROCESS.md)).

| Artifact | Description |
| --- | --- |
| `FREQ-{version}.apk` | Android listener |
| `FREQ-Studio-{version}-Setup.exe` / `-Portable.exe` | FREQ Studio (all desks) |

**1.2.0** on GitHub Releases may still list the older per-desk installers. New builds ship only the APK and **FREQ Studio**.

### Build Studio (Windows)

```bash
cd desktop && npm ci && npm --prefix .. ci
npm run dist:win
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
