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

- **FREQ Stream (Windows `.exe`)** — required to send audio to Icecast.
- **FREQ Listener (Android APK)** — listen on phone / in-dash; not a broadcaster.

## Listener apps

Same account can sign in on web and mobile; listening works without an account, following and creator tools require sign-in.
