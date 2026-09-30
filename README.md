<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/drive/1bwmpdW7ty3ZZr5CFpflLT91xwPlBZA6q

**Platform split:** The website is for **public listening**, accounts, billing, monetization settings, and stream configuration. **Live hosting** is only inside the Windows app [FREQ](desktop/README.md). Accounts live in **Supabase**; the site deploys on **Vercel**. See [docs/PLATFORM.md](docs/PLATFORM.md) and [docs/SUPABASE.md](docs/SUPABASE.md).

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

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
