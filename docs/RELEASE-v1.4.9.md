# FREQ 1.4.9 — phone playback stays on in the background

FREQ 1.4.9 makes background listening real on phones. The Android app keeps a foreground media service and media session alive for the whole show: lock the screen, open another app, swipe FREQ from recents, or let the phone settle into Doze and the audio keeps playing. The mobile website and installed web app now use a proper Media Session with the FREQ card, metadata and play/pause/stop actions, including Safari's audio interruption and resume.

The 1.4.8 black/faded-green look, channels, Studio, About breakdown and every other feature stay.

## Android app

- **Foreground media service.** `PlaybackService` is a Media3 `MediaLibraryService` with a `MediaSession` and ExoPlayer. It owns playback, not the WebView, so it survives the screen locking, the activity going to the background, another app opening and the task being removed from recents while the listener still wants the show.
- **Doze and network.** A partial wake lock and a high-performance Wi-Fi lock are held only while the listener wants playback (playing, buffering, paused for a call or reconnecting). They are released on user pause or Stop. ExoPlayer also uses network wake mode.
- **Media card.** Custom notification provider with the FREQ app icon as artwork, the current track as the title, the station name as the artist and `Radio, Live. Own the Air` as the album line, in the faded-green theme. Large actions are play/pause and Stop; Stop is also the swipe-away/cancel action. Tapping the card opens FREQ on that station (cold start and warm).
- **Lockscreen / notification / Bluetooth controls.** Play, pause and Stop go through the session to the player. Metadata updates when the track changes without restarting the stream (`replaceMediaItem` with the same URI).
- **Audio focus and headphones.** ExoPlayer handles audio focus. A call or another transient interruption holds playback suppressed and resumes when audio focus returns. Pulling headphones pauses immediately. A permanent focus loss (another music app) or a route loss pauses and leaves the card with Play so the listener can resume.
- **Stop rules.** Pausing keeps the service and card ready to resume. Stop, the notification swipe/cancel action, or task removal after the listener has already paused closes the service and clears the card. Swiping FREQ from recents while it is playing does not stop the show.
- **Auto-reconnect.** If the live stream drops or ends unexpectedly, the player wrapper reports `BUFFERING` with play intent to the media session, so the notification and lockscreen card stay posted through the reconnect. Retries back off 1 s, 2 s, 4 s, 8 s, then 15 s, resetting after playback returns. Listener presence pings now live in the service, so counts stay right in the background without double counting the WebView.
- **Manifest.** Adds Wi-Fi state permissions needed for the Wi-Fi lock; existing `mediaPlayback` foreground service type and media permissions stay.

## Mobile site and installed web app

- **Media Session.** `lib/mediaSession.ts` sets the browser audio session to `playback` where supported, publishes card metadata (station as artist, current track as title, show/live fallback, FREQ tagline) and FREQ artwork at 96, 128, 192, 256, 384 and 512 px, and registers play, pause and stop handlers. Previous/next/seek actions are cleared so the lockscreen only shows controls that make sense for live radio.
- **Background and lockscreen.** The same `<audio>` element plays and handles media-session actions, so screen lock and browser backgrounding on Android and iOS Safari keep audio and controls working. The show ending or leaving the station clears the media card.
- **Safari interruptions.** Uses `navigator.audioSession` state changes where available plus a pause-state check for Safari interruptions (calls, Siri, another app): marks playback interrupted, pauses the card, and resumes when audio is free again. Resume retries when the page becomes visible or focused, on `pageshow` and when back online.
- **Installable web app.** Adds `manifest.webmanifest`, FREQ icons, Apple touch icon, theme/meta tags and a tiny production-only service worker that never caches audio. Installing FREQ from Chrome or Safari standalone gives the installed app the same media session and card.

## Shared

- `shared/mediaCard.ts` and `shared/mediaCard.test.ts`: one card-title/artist rule for the website and the Android unit tests; Android mirrors it in `PlaybackCard.kt`.
- `shared/listenState.ts`: new `interrupted` phase for a call/audio interruption, with tests.
- Version: Studio desktop `1.4.9`, Android `versionName 1.4.9`, `versionCode 26`.
- Release workflow runs `./gradlew testDebugUnitTest` before building the signed APK.

## Checks done

- Web shared tests (`node --test shared/*.test.ts`): 49 passed.
- Web production build (`npm run build`): passed; `dist/` includes `manifest.webmanifest`, `sw.js` and FREQ icons.
- Desktop TypeScript (`npx tsc --noEmit -p desktop/tsconfig.json`): passed.
- Android unit tests with JDK 17 and Android SDK 35 (`./gradlew testDebugUnitTest --no-daemon`): passed, 17 tests total, 14 new:
  - `PlaybackCardTest` (5): artist/title/album, fallbacks, whitespace, media-id round trip.
  - `ReconnectPolicyTest` (5): backoff schedule, buffering masking while reconnect is wanted, play intent, user-pause/focus/headphone intent clearing, auto-reconnect guard.
  - `ListenerDeepLinkTest` (4): station query added, preserved and replaced; encoding; blank id ignored.
  - `BundledWebTest` (3, existing).
- Android debug build (`./gradlew assembleDebug --no-daemon`): passed.
- Release workflow `TBD` (`resolve`, `bump`, `build-android`, `build-windows`, `publish`): **to be recorded after dispatch**.
- Not verifiable on this Linux VM: real phone lockscreen/notification/audio/Doze/call/headphone behavior, iOS Safari interruption behavior, and the signed Windows/Android artifacts. Those are built by the workflow and need the real-phone checks below.

## Needs a real phone test

- **Android APK 1.4.9:** install over 1.4.8, play a live station, lock the screen and wait several minutes; confirm audio continues and the lockscreen card shows FREQ icon, track title, station name, play/pause and Stop. Open another app and return; sound should continue. Swipe FREQ from recents while playing; sound should continue. Tap the card; FREQ should open on that station.
- **Interruptions:** take a call or trigger another transient audio interruption; confirm audio pauses and resumes after. Pull headphones/Bluetooth earbuds; confirm audio pauses and stays paused until Play. Start another music app; confirm FREQ pauses with Play available. Let the phone sit idle (Doze) on a long show; confirm playback keeps going.
- **Stream drop:** turn Wi-Fi/mobile data off for 10–20 seconds while playing; confirm the card stays and playback resumes when the connection returns. Stop/swipe the card away; confirm the service stops and the card disappears.
- **Mobile site / PWA on Android Chrome and iPhone Safari:** play, lock the screen, background Safari/Chrome; confirm audio continues and the lockscreen card shows the FREQ icon, station name as artist and current track as title with play/pause. On iPhone, test a call/Siri interruption and confirm playback resumes after. Install as a web app and repeat.

## Release assets

Release `v1.4.9`: **to be filled after the release workflow finishes.**
