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

**Accounts (optional):** Accounts use the `/api` routes on Vercel with a Google Sheet as the database — [docs/SHEETS.md](docs/SHEETS.md). Run `vercel dev` with the env vars from [.env.example](.env.example) to test them locally.

FREQ Studio serves listeners on the LAN when the producer starts the station (WiFi bar, usually port **8787**).

## Database (Google Sheets)

1. Create a Google Sheet and a Google Cloud service account; share the Sheet with the service account as Editor.
2. Set `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY`, `SHEET_ID` and `JWT_SECRET` in Vercel (placeholders in [.env.example](.env.example)).
3. Run `node scripts/setup-sheet.mjs` to create the tabs and headers.

One tab per table:

| Tab | Columns |
| --- | --- |
| Users | id, email, password_hash, created_at |
| Profiles | id, email, display_name, handle, has_station, station_name, created_at |
| StreamSettings | user_id, mount, bitrate_kbps, public_listen_url, stream_key, icecast_host, icecast_port |
| Billing | user_id, plan_id, plan_label, status, renews_at, payment_method_last4 |
| StaffMembers | user_id, role, title, assigned_at, assigned_by, notes |
| Stations | id, owner_id, name, host_name, genre, description, is_live, listeners, current_track, listen_url, updated_at |

Auth is scrypt-hashed passwords in **Users** plus signed JWT sessions (`JWT_SECRET`). Tradeoffs and API routes: [docs/SHEETS.md](docs/SHEETS.md).

## Downloads

**[GitHub Releases (latest)](https://github.com/TheMarkkBradonCollective/FREQ/releases/latest)** — **1.3.2** is the current release: **FREQ Studio** (Windows) and **FREQ Listener** (APK). See [v1.3.2 notes](docs/RELEASE-v1.3.2.md). Cut locally with [docs/RELEASE-PROCESS.md](docs/RELEASE-PROCESS.md). Deploy the site on [Vercel](docs/VERCEL.md).

| Artifact | Description |
| --- | --- |
| `FREQ-{version}.apk` | Android listener |
| `FREQ-Studio-{version}-Setup.exe` / `-Portable.exe` | FREQ Studio (all desks) |

Ships **FREQ-1.3.2.apk** and **FREQ-Studio-1.3.2** Setup + Portable only.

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
| Sheets backend + Vercel | [docs/SHEETS.md](docs/SHEETS.md) |
| Staff roles | [docs/STAFF.md](docs/STAFF.md) |
| Sheet setup script | [scripts/setup-sheet.mjs](scripts/setup-sheet.mjs) |
| Studio / DJ / Video | [desktop/README.md](desktop/README.md) |
| Android listener | [android/README.md](android/README.md) |
| **Ship all artifacts** | [docs/RELEASE-PROCESS.md](docs/RELEASE-PROCESS.md) |
