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

**Accounts (optional):** Accounts use the `/api` Pages Functions with Neon Postgres. Run `npx wrangler pages dev dist` with a `.dev.vars` file; see [docs/CLOUDFLARE.md](docs/CLOUDFLARE.md).

FREQ Studio serves listeners on the LAN when the producer starts the station (WiFi bar, usually port **8787**).

## Database and hosting (Neon + Cloudflare)

1. Neon project **FREQ**: apply [`db/schema.sql`](db/schema.sql).
2. Cloudflare Pages project `freq`: set the `DATABASE_URL` and `JWT_SECRET` secrets with wrangler.
3. `npm run build && npx wrangler pages deploy dist --project-name freq`. Details are in [docs/CLOUDFLARE.md](docs/CLOUDFLARE.md).

## Downloads

**[GitHub Releases (latest)](https://github.com/TheMarkkBradonCollective/FREQ/releases/latest)** — **1.3.2** is the current release: **FREQ Studio** (Windows) and **FREQ Listener** (APK). See [v1.3.2 notes](docs/RELEASE-v1.3.2.md). Cut locally with [docs/RELEASE-PROCESS.md](docs/RELEASE-PROCESS.md). Deploy the site on [Cloudflare Pages](docs/CLOUDFLARE.md).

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
| Neon + Cloudflare | [docs/CLOUDFLARE.md](docs/CLOUDFLARE.md) |
| Staff roles | [docs/STAFF.md](docs/STAFF.md) |
| SQL schema | [db/schema.sql](db/schema.sql) |
| Studio / DJ / Video | [desktop/README.md](desktop/README.md) |
| Android listener | [android/README.md](android/README.md) |
| **Ship all artifacts** | [docs/RELEASE-PROCESS.md](docs/RELEASE-PROCESS.md) |
