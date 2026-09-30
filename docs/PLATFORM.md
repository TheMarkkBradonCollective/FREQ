# FREQ platform split

**Local channel (WiFi)** vs **Satellite channel (online)** — who hears the mix, sign-in, and what gets saved — is defined in [CHANNELS.md](./CHANNELS.md).

## Website (this repo — Vite/React)

| Allowed | Not allowed |
|---------|----------------|
| Public browsing & listening | Live audio ingest / “Go live” |
| Sign up, sign in, account settings | Browser-based DJ studio |
| Billing & plan selection (UI → payment provider) | Encoder / microphone broadcast |
| Monetization configuration | |
| Stream metadata: mount, bitrate, keys (display for copy into apps) | |
| Station page setup, schedule, library management (metadata) | |

Accounts, billing, and stream settings are stored in **Supabase** (`profiles`, `stream_settings`, `billing`). The site is deployed on **Vercel**. See [docs/SUPABASE.md](SUPABASE.md). The browser keeps only the Supabase auth session so a refresh stays signed in.

## Broadcast clients

- **FREQ Studio (Windows `.exe`)** — required to send audio. **No FREQ sign-in** — open the app, press **GO LIVE**, and share the WiFi link. Hosts mix on four channels and run the shared show from here: voice lines, polls, song requests, library visibility, and the set list. That show lives in the Studio process and is served on the WiFi link with the listener site. **Separate DJ** hides the decks and takes the DJ master from a capture card, with a master volume on this desk.
- **FREQ DJ Studio (Windows `.exe`)** — the DJ's mix app: library, four decks, and master output. The host captures that output. It does not go live by itself.
- **FREQ Listener (Android APK)** — listen on phone / in-dash; not a broadcaster.

## Listener apps

Listening and browsing stations work **without** an account on web and in the listener app.

On the **public website**, sign-in is required to follow, chat, react, vote, request songs, join voice lines, and other interactions.

On **FREQ Studio WiFi** (Studio `.exe` GO LIVE, or the APK pointed at a Studio link), the same interactions work **without** a cloud account — listeners use a display name on the LAN. That path is for offline WiFi beta testing of Studio + Listener together.

### What talks to the public website?

| Client | Default load | Depends on Vercel? |
|--------|----------------|-------------------|
| **FREQ Studio `.exe`** | Local Studio UI (`file://` inside the app) | **No** — WiFi share serves a **listener-only** web build from `resources/web` inside the installer. |
| **FREQ Listener APK** | Bundled `freq-web` assets via Android `WebViewAssetLoader` | **No** — not your deployed site unless you type a custom URL in Settings (e.g. a Studio WiFi link on LAN). |
| **Public website** | Vercel | Yes (that is the product). |

APK and Studio WiFi bundles are built with `npm run build:listener` (listener UI only). Demo station data ships in the JS bundle (`constants.ts`); live show audio on WiFi comes from the Studio process on your network (`/live.mp3`), not from the website.

Listener and website builds compile **Tailwind and fonts into the Vite bundle** (no CDN required for the UI shell).
