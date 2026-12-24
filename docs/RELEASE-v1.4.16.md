# FREQ 1.4.16 — Android listener app rebuilt for bad networks

FREQ 1.4.16 is a full rebuild of the Android listener app and the shared code it needs. Playback now survives a dropped stream, a phone call, a WiFi-to-5G switch and a short loss of signal, and it resumes the same station by itself. Duplicate channels and shows are fixed at the source. The listener app gets a polished black and faded-green look with a full-screen Now Playing screen, while the website, browser desk, Studio RGB look and channel team panel are not changed.

## Connectivity fixes

- **Plain player states everywhere:** Connecting, Live, Reconnecting and Offline, each with a tap to retry. The same states are used on the station page, in the full-screen Now Playing screen and on the notification.
- **Android media service reconnect:** the native ExoPlayer player uses shorter timeouts (10s connect, 15s read) and one quick load retry, then its own backoff takes over: 1s, 2s, 4s, 8s, then every 15s. The foreground card and lock-screen controls stay alive while it reconnects, and the notification stays in step.
- **Network watch in the app and service:** Android's connectivity callback spots WiFi to 5G switches, signal loss and signal return. When the network drops the player shows Offline. When the network comes back it reconnects at once instead of waiting out the backoff, to the same station.
- **Calls, other apps and headphones:** a call or other transient audio loss no longer clears the listener's intent to listen. The same station resumes when audio is free again, and headphones pulled still pause as before.
- **API timeouts and retries:** every API call (stations, station page, chat, charts, history, auth) has a 10-second timeout. Safe reads (GET/HEAD) retry once with a short delay after a timeout, network drop, 5xx, 408 or 429. Sends (POST/PATCH/DELETE) are never repeated silently. Failures show a short plain message with Retry instead of a spinner that never ends. The existing "session replaced on another device" sign-out is kept.
- **Offline screen up front:** with no network and no saved stations, the listener app shows a friendly Offline screen and retries by itself when the network returns. When saved stations exist they stay on screen with a clear offline line, and polling stops until the network is back.
- **Public stream links only:** the listener uses the station's public listen link on our own relay domain from the API, never a local or bare IP. A bug that could build the relay URL from the bundled in-app host (`appassets.androidplatform.net`) is fixed. The Android catalog and player rebuild every stream link on the public relay domain; only a Studio-on-this-network entry saved in settings may use a LAN address.
- **Browser fallback:** the website player also auto-reconnects on a dropped stream with the same backoff and reconnects when the browser reports the network is back.

## Why channels and shows appeared twice

- The live catalog was loaded every 5 seconds and merged with saved cache rows and the local Studio row without removing repeats. A station could exist once with an old row id and again with the new row id, and a channel with the same handle could be listed twice. There was no dedupe by station id or channel handle in the catalog, following, charts, live-now row or search.
- Channel history only skipped a repeat visit within 60 seconds at the head of the list, and its clean-up keyed rows by id or by name, not both. Tuning back to a channel after a minute, or old rows without an id plus new rows with an id, produced two entries for the same channel.
- Charts and recent plays had no dedupe for repeated play rows.

**Fix at the source:** a new shared `shared/stationList.ts` keeps one station per station id and one channel per channel handle (relay key first, else host; extra channels such as `handle_2` stay separate). When two rows clash, the live, busier row wins in the same position. The same rules run in the catalog service, saved cache, following, charts and history cleaning, search, the live-now row, the Android native catalog and Android Auto browsing. Pull-to-refresh and the live poll replace the list with the clean result instead of appending. Channel history now lists each channel once with its newest visit. The website uses the same shared fix because these were data bugs.

## What looks and feels better in the listener app

All visual changes are scoped to the Android listener bundle (`html.freq-listener`); the website UI, browser desk, Studio RGB look and channel team panel keep their current look.

- **Loading and empty states:** a calm skeleton on the first load, plain empty messages, and error states with a Retry button on Home, Charts, Following, station stats and Now Playing.
- **Pull to refresh:** pull down at the top of Home, Charts, History, Following and You to refresh the station list cleanly, with a clear Refreshing label. The pull does not fight inner list scrolling.
- **Full-screen Now Playing:** station artwork or a green initial tile, live badge, listener count, show title, now playing track with a smooth marquee when the text is long (static fade with reduced motion), a small animated faded-green level look, big play/pause, like, share, send to chat, volume slider and Retry. The big button turns into Retry while stalled.
- **Volume is real on Android:** the volume slider now sets the native ExoPlayer volume, not only the browser audio element.
- **Lock screen and notification:** track title, station name, show title ("On air: …") and a plain Connecting / Reconnecting / Offline status line, with play/pause and stop controls kept.
- **Navigation:** bottom tabs stay Home, Charts, History, Following and You. In the listener app, visited tabs stay mounted so switching back is instant and keeps their state. Back closes the full-screen player first, then returns from the station page to the tab it came from, both for the in-app back button and Android hardware back.
- **Edge-to-edge and system bars:** the app draws edge to edge with safe insets for status bar, navigation bar and display cutout, so fold screens and modern Android layouts fit cleanly. Status and navigation bars stay dark with dark bar icons off (light icons on).
- **Accessibility:** 44dp+ tap targets on key controls, content descriptions and labels on icon buttons, aria-current on tabs, reduced-motion support, focus outlines, readable faded-green/black contrast.

## Version and release

Platform version **1.4.16** everywhere: root and desktop `package.json` + lock files, Android `versionName 1.4.16`, `versionCode 33`, `shared/version.test.ts`, and these notes. Release artifacts for tag `v1.4.16`: Windows Setup exe, Portable exe, Android APK, `latest.yml` and blockmap, built by `release-all.yml` against the owner's Cloudflare API base.

## Checks done in this workspace

- Shared tests: **147 passed, 0 failed** (new tests cover station/channel dedupe, play/chart dedupe, channel history dedupe, API timeout/retry rules, plain error text, reconnecting/offline state mapping, native state mapping, reconnect backoff, public stream links and the in-app asset host guard; the latest `main` chat fixes and their tests are merged in).
- Desktop tests: **112 passed, 0 failed**.
- Desktop type check (`npx tsc --noEmit -p desktop/tsconfig.json`): passed.
- Desktop renderer build (`npm --prefix desktop run build`): passed.
- Web production build (`npm run build`): passed.
- Android unit tests (`./gradlew testDebugUnitTest`): **26 passed, 0 failed** (reconnect policy, network return, call suppression resume, connection labels, stream URL policy, catalog dedupe rules).
- Android debug APK built in this workspace with the listener web bundle and the production API base: `app-debug.apk` (19 MB).
- Listener bundle sync (`./scripts/sync-android-web-assets.sh` with `VITE_FREQ_API_BASE=https://freq.themarkkbrandoncollective.workers.dev`): passed, and the built bundle references that API base.
- Release APK is built and signed by the `release-all.yml` GitHub workflow for tag `v1.4.16`.

## What only a real phone can show

- A real dropped stream and reconnect (turn airplane mode on and off mid-song), and a real WiFi to 5G switch, checking the station resumes without a tap.
- A real incoming phone call and a Bluetooth/headset interruption, confirming the same station resumes when the call ends.
- Lock-screen and notification controls on a real Android phone, including track, station, show title and the Reconnecting/Offline line, with the screen off and the app in the background.
- Real background playback through Doze and the Foreground Service notification permission prompt on Android 13+.
- Fold-screen and edge-to-edge layout on the owner's phone (folded and unfolded), including gesture navigation and display cutout.
- Real audio output for the volume slider and the visual level animation, and real touch feel for pull-to-refresh and the full-screen Now Playing swipe/back flow.
- Android Auto / Bluetooth media browsing, which needs a real head unit or car.
- APK install and update over the previous 1.4.15 build (signature, versionCode 33), sign-in, chat, charts and history with real accounts.
