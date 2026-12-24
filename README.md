# FREQ — Own the air

Live radio for DJs and listeners: **website** (listen, accounts, billing), **FREQ Studio** (Windows exe), **FREQ Studio for Chromebook** (installable browser-based DJ and host app), and **FREQ Listener** (Android).

**Platform split:** The website is listener-first for public listening, accounts, billing, monetization, station pages, song requests and platform staff (support → founder — see [docs/STAFF.md](docs/STAFF.md)). The **Windows exe is the full FREQ Studio**. The **Chromebook app** is the browser-based DJ and host app installed from `/desk`; see [docs/BROWSER-DESK.md](docs/BROWSER-DESK.md). In Windows Studio, sign in on Station as Producer, Host, DJ, Sound, Broadcast, Digital, or Moderation. The producer opens the station; everyone else joins with the station ID and connect key. Sound is the mix desk. FREQ is radio only: there is no video desk. **Pop out** follows the open tab. See [desktop/README.md](desktop/README.md).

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

**[GitHub Releases (latest)](https://github.com/TheMarkkBradonCollective/FREQ/releases/latest)** — **1.3.3** is the current release: **FREQ Listener** (APK) with native background playback and Android Auto media browsing, and **FREQ Studio** rebuilt for the Neon + Cloudflare backend with the video desk removed (radio only). See [v1.3.3 notes](docs/RELEASE-v1.3.3.md). Cut locally with [docs/RELEASE-PROCESS.md](docs/RELEASE-PROCESS.md). Deploy the site on [Cloudflare Pages](docs/CLOUDFLARE.md).

| Artifact | Description |
| --- | --- |
| `FREQ-ANDROID-{version}.apk` | Android listener |
| `FREQ-Studio-{version}-Setup.exe` / `-Portable.exe` | FREQ Studio (all desks) |

Ships **FREQ-ANDROID-1.3.3.apk** and **FREQ-Studio-1.3.3** Setup + Portable. Both use the same API, accounts, and catalog.

### Build Studio (Windows)

```bash
cd desktop && npm ci && npm --prefix .. ci
npm run dist:win
```

### Build Listener APK

The APK talks to the same API and accounts as the website, so its origin is
baked in at build time:

```bash
VITE_FREQ_API_BASE=https://<your-freq-site> ./scripts/sync-android-web-assets.sh
cd android && ./gradlew assembleRelease
```

Signing comes from `android/keystore.properties` or `FREQ_ANDROID_*` environment
variables — never from the repo. See [android/README.md](android/README.md).

Details: [android/README.md](android/README.md).

## Docs

| Topic | File |
| --- | --- |
| Neon + Cloudflare | [docs/CLOUDFLARE.md](docs/CLOUDFLARE.md) |
| Staff roles | [docs/STAFF.md](docs/STAFF.md) |
| SQL schema | [db/schema.sql](db/schema.sql) |
| Studio / DJ / Sound | [desktop/README.md](desktop/README.md) |
| Chromebook DJ and host app | [docs/BROWSER-DESK.md](docs/BROWSER-DESK.md) |
| Android listener | [android/README.md](android/README.md) |
| **Ship all artifacts** | [docs/RELEASE-PROCESS.md](docs/RELEASE-PROCESS.md) |
