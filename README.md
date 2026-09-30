<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/drive/1bwmpdW7ty3ZZr5CFpflLT91xwPlBZA6q

**Platform split:** The website is for **public listening**, accounts, billing, monetization settings, and stream configuration. **FREQ Studio** is the Windows app for hosts: four-channel decks, mic, controllers, and the live show (voice lines, polls, requests, library, and set list). **Separate DJ** turns that desk into station production and takes the DJ's master from a capture card. **FREQ DJ Studio** is the DJ's own mix app. It is not a copy of the website. People on the same WiFi open the link from Studio and share that show while they listen. Premium hosts can add a camera and station design. Everyone can listen; only premium members can watch premium video. See [desktop/README.md](desktop/README.md).

## Run locally (including other devices on your WiFi)

**Prerequisites:** Node.js

1. Install dependencies: `npm install`
2. Start FREQ for this computer and everyone on the same WiFi:

   `npm run share`

   You open `http://localhost:3000`. Other phones and laptops on that WiFi open the **Network** link printed in the terminal, for example `http://192.168.1.20:3000`. If Windows Firewall asks, allow Node.js on private networks. `npm run dev` does the same thing.

3. Optional: set the Supabase keys from [docs/SUPABASE.md](docs/SUPABASE.md) for accounts. If you sign up from a phone on the WiFi link, add that `http://192.168.x.x:3000` address to the Supabase redirect URL list.

The Windows app also serves FREQ on the WiFi as soon as it opens. The address is shown in the **WiFi test** bar (usually port 8787). Listeners on that WiFi open the link, pick a station, and press play. They hear the PC’s mix while **Go live** is running. Icecast password is optional for WiFi listening.

## Test builds

**Download from [GitHub Releases](https://github.com/TheMarkkBradonCollective/FREQ/releases/latest)** (Listener APK **0.1.5** — use this if the app shows “could not load / network error”. Studio/DJ **0.1.2** on the v0.1.2 release).

The same files are also in the `releases/` folder on `main`:

| File | What to run |
| --- | --- |
| `releases/FREQ-Studio-0.1.2-Setup.exe` | FREQ Studio installer (WiFi share includes latest listener UI) |
| `releases/FREQ-Studio-0.1.2-Portable.exe` | FREQ Studio, no install |
| `releases/FREQ-DJ-Studio-0.1.2-Setup.exe` | FREQ DJ Studio installer |
| `releases/FREQ-DJ-Studio-0.1.2-Portable.exe` | FREQ DJ Studio, no install |
| `releases/FREQ-Listener-0.1.5.apk` | Android listener (signed; bundled UI load fix; green FREQ branding) |

These files are in the repository, not gitignored, so they can be downloaded from GitHub.

## FREQ Stream (Windows `.exe` for DJ hardware)

Desktop broadcaster: capture audio from your controller USB interface (e.g. **Pioneer DDJ-RB**) and stream to Icecast. See [desktop/README.md](desktop/README.md).

```bash
cd desktop
npm install
npm run dist:win
```

## FREQ Listener (Android APK + in-dash)

Android app with bundled listener UI and **Android Auto / car display** support. See [android/README.md](android/README.md).

```bash
./scripts/sync-android-web-assets.sh
cd android && ./gradlew assembleRelease
```
