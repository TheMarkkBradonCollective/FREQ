# FREQ platform split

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

- **FREQ Studio (Windows `.exe`)** — required to send audio. Hosts mix on four channels and run the shared show from here: voice lines, polls, song requests, library visibility, and the set list. That show lives in the Studio process and is served on the WiFi link with the listener site. **Separate DJ** hides the decks and takes the DJ master from a capture card, with a master volume on this desk.
- **FREQ DJ Studio (Windows `.exe`)** — the DJ's mix app: library, four decks, and master output. The host captures that output. It does not go live by itself.
- **FREQ Listener (Android APK)** — listen on phone / in-dash; not a broadcaster.

## Listener apps

Same account can sign in on web and mobile; listening works without an account, following and creator tools require sign-in.
