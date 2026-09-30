<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/drive/1bwmpdW7ty3ZZr5CFpflLT91xwPlBZA6q

**Platform split:** The website is for **public listening**, accounts, billing, monetization settings, and stream configuration. **FREQ Studio** is the Windows app for hosts. **DJ**, **Production**, and **Video** are separate screens: the DJ screen opens on two decks (add more, or follow a plugged-in controller) and runs from the laptop with no hardware; the production screen is the live show (voice lines, polls, requests, set list, stream); the video screen is an OBS-style program mixer (Sources and Scenes tabs for cameras and displays). **Prod monitor** / **Video monitor** can put those views on a second display. **Separate DJ** mutes the local decks and takes the DJ's master from a capture card. **FREQ DJ Studio** is the DJ's own mix app. People on the same WiFi open the link from Studio and share that show while they listen. The Video screen handles cameras, displays, and scenes with no feature lock in the current build (activation tiers may come later in the `.exe`). See [desktop/README.md](desktop/README.md).

## Run locally (including other devices on your WiFi)

**Prerequisites:** Node.js

1. Install dependencies: `npm install`
2. Start FREQ for this computer and everyone on the same WiFi:

   `npm run share`

   You open `http://localhost:3000`. Other phones and laptops on that WiFi open the **Network** link printed in the terminal, for example `http://192.168.1.20:3000`. If Windows Firewall asks, allow Node.js on private networks. `npm run dev` does the same thing.

3. Optional: set the Supabase keys from [docs/SUPABASE.md](docs/SUPABASE.md) for accounts. If you sign up from a phone on the WiFi link, add that `http://192.168.x.x:3000` address to the Supabase redirect URL list.

The Windows app also serves FREQ on the WiFi as soon as it opens. The address is shown in the **WiFi test** bar (usually port 8787). Listeners on that WiFi open the link, pick a station, and press play. They hear the PC’s mix while **Go live** is running. Icecast password is optional for WiFi listening.

## Test builds

**Download from [GitHub Releases](https://github.com/TheMarkkBradonCollective/FREQ/releases/latest)** (Listener APK **0.1.8**. Studio/DJ **0.1.3** on the v0.1.3 release).

On **`main`**, `releases/` includes **`FREQ-Listener-0.1.8.apk`** (and older 0.1.2 Studio/DJ `.exe` files until new Windows builds land). The [v0.1.3 release](https://github.com/TheMarkkBradonCollective/FREQ/releases/tag/v0.1.3) ships the listener APK now; attach Studio/DJ **0.1.3** installers after `npm run dist:win` and `npm run dist:dj:win` on Windows (or from the **Build FREQ Stream (Windows)** GitHub Action once Actions run successfully).

| File | What to run |
| --- | --- |
| `FREQ-Listener-0.1.8.apk` | Android listener (signed; bundled UI, no website link) |
| `FREQ-Studio-0.1.3-Setup.exe` / `-Portable.exe` | FREQ Studio (build or CI artifact) |
| `FREQ-DJ-Studio-0.1.3-Setup.exe` / `-Portable.exe` | FREQ DJ Studio (build or CI artifact) |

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
