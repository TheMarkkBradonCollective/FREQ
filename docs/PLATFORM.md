# FREQ platform split

**Local channel (WiFi)** vs **Satellite channel (online)** — who hears the mix, sign-in, and what gets saved — is defined in [CHANNELS.md](./CHANNELS.md).

## Website (this repo — Vite/React)

| Allowed | Not allowed |
|---------|----------------|
| Public browsing & listening | Encoder control (that stays in FREQ Producer Studio) |
| Sign up, sign in, account settings | Browser-based DJ studio |
| Billing & plan selection (UI → payment provider) | Encoder / microphone broadcast |
| Monetization configuration | |
| Stream metadata: mount, bitrate, keys (display for copy into apps) | |
| Station page setup, schedule, library management (metadata) | |

Accounts, billing, and stream settings are stored in **Neon Postgres** (`profiles`, `stream_settings`, `billing`) behind the `/api` Pages Functions. The site is deployed on **Cloudflare Pages**. See [docs/CLOUDFLARE.md](CLOUDFLARE.md). The browser keeps only a signed session token so a refresh stays signed in.

## Broadcast clients

- **FREQ Producer Studio (Windows `.exe`)** — opens this producer’s station in pre-stream and is the only app that goes on air. The Station tab picks the show, assigns the team, and drives the encoder.
- **FREQ Host Studio, FREQ DJ Studio, FREQ Sound Studio, FREQ Broadcast Studio, FREQ Digital Studio, FREQ Moderation Studio** — join a station that Producer Studio already has open. They do not create a second station. Host Studio does not own Go on air. FREQ is radio only: there is no video studio.
- **FREQ Listener (Android APK)** — listen on phone / in-dash; not a broadcaster.

## Listener apps

Listening and browsing stations work **without** an account on web and in the listener app.

On the **public website**, sign-in is required to follow, chat, react, vote, request songs, join voice lines, and other interactions.

On a **FREQ Producer Studio** station link, anyone can open the pre-stream page (static until on air). Registered listeners can comment. Those comments are not pushed. The real stream starts when the producer goes on air.

### What talks to the public website?

| Client | Default load | Depends on Cloudflare Pages? |
|--------|----------------|-------------------|
| **FREQ Host Studio `.exe`** | Local Studio UI (`file://` inside the app) | **No** — WiFi share serves a **listener-only** web build from `resources/web` inside the installer. |
| **FREQ Listener APK** | Bundled `freq-web` assets inside the app | **No** — not your deployed site unless you type a Studio WiFi address in Settings. |
| **Public website** | Cloudflare Pages | Yes (that is the product). |

APK and Studio WiFi bundles are built with `npm run build:listener` (listener UI only). Demo station data ships in the JS bundle (`constants.ts`); live show audio on WiFi comes from the Studio process on your network (`/live.mp3`), not from the website.

Listener and website builds compile **Tailwind and fonts into the Vite bundle** (no CDN required for the UI shell).
