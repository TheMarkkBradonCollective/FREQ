# FREQ Android Listener 1.3.3 — build and test report

Platform release: **1.3.3 / versionCode 18** (Windows Studio remains 1.3.2; the API and
stream protocol are unchanged, so mixed versions stay compatible).

| Item | Value |
| --- | --- |
| Package | `com.tmbcworks.freq.listener` (unchanged) |
| versionName / versionCode | `1.3.3` / `18` |
| minSdk / targetSdk / compileSdk | 29 / 35 / 35 |
| APK | `releases/FREQ-ANDROID-1.3.3.apk` (14,756,472 bytes) |
| SHA-256 | `1c5a15ea55f4e2df78662b4394899c6f921452b1fd491880c263c441e871885d` |
| Signing | APK Signature Scheme v2 verified, RSA 4096 |
| Signer SHA-256 | `0dba31f5c19132cd4b5709fa85f8f8a71823ae00932c79ef5ffa23bcb7abd05b` |

`apksigner verify` reports `Verifies`, v2 `true`, DN `CN=FREQ Listener, OU=Android, O=FREQ, C=US`.
`aapt2 dump badging` reports `versionCode='18' versionName='1.3.3'`, label `FREQ Listener`.

## What changed

**Native playback instead of WebView audio.** Playback moved from an HTML5 `<audio>`
element inside the WebView to ExoPlayer inside a `MediaLibraryService`
(`android/app/src/main/java/com/tmbcworks/freq/listener/PlaybackService.kt`). The web UI
sends play/pause/stop over a `FreqNative` bridge and mirrors the state that comes back
(`lib/nativePlayback.ts`, `components/StationListenerView.tsx`). Background audio,
lock-screen and headset transport, the media notification and media browsing are only
possible from a media session, not from page audio.

**Real Android Auto / media browsing.** The previous build registered a Car App Library
navigation app that never exposed media. It is replaced by a media browse tree
(`freq_root` → `freq_live` → playable stations) served by the media library session, plus
`automotive_app_desc` (`<uses name="media"/>`). No developer settings or unsupported
workarounds are required or suggested.

**Station catalog from the same API as the website.** `StationCatalog.kt` reads
`GET {FREQ_API_BASE}/api/stations`, caches the last good response for offline browsing,
and adds the optional "Studio on this network" LAN entry. There is no Android-only
database, account system or catalog.

**API origin is injected at build time and enforced.** `scripts/sync-android-web-assets.sh`
now refuses to produce assets without `VITE_FREQ_API_BASE`; the release workflow requires
the `FREQ_API_BASE` repository variable. This was the reason the shipped 1.3.2 APK had no
catalog and no sign-in: the assets were always bundled with an empty API base.

**Permissions.** `RECORD_AUDIO` and the blanket `onPermissionRequest` grant are removed —
the listener never captures audio. `POST_NOTIFICATIONS` is requested on first playback.

**Signing.** The previous keystore was public in the repository, so it was replaced with a
new key. Secrets live in GitHub Actions (`FREQ_ANDROID_KEYSTORE_BASE64`,
`FREQ_ANDROID_KEYSTORE_PASSWORD`, `FREQ_ANDROID_KEY_ALIAS`, `FREQ_ANDROID_KEY_PASSWORD`)
and locally in git-ignored `android/keystore.properties`. Because the key changed, 1.3.2
installs cannot be upgraded in place — see *Install / upgrade*.

**Defect found during device testing and fixed.** The first 1.3.3 build blanked the UI on
launch. `@JavascriptInterface` methods run on the WebView JavaBridge thread, and Media3
asserts that `MediaController` is read on the thread that created it, so
`FreqNative.playbackState()` threw `IllegalStateException: MediaController method is called
from a wrong thread`. The activity now keeps a main-thread `cachedStateJson` snapshot that
the bridge returns (`MainActivity.kt`), and bridge failures are logged and answered with a
safe value instead of throwing into the page. The web side also guards every bridge call so
a failing bridge degrades to HTML5 audio rather than aborting the render.

## Verification performed

### Build

```
FREQ_ALLOW_LOCAL_ONLY=1 ./scripts/sync-android-web-assets.sh   # bundle built + synced
cd android && ./gradlew assembleRelease --no-daemon            # BUILD SUCCESSFUL
cd android && ./gradlew testDebugUnitTest --no-daemon          # BUILD SUCCESSFUL
npx tsc --noEmit -p tsconfig.json                              # no errors outside desktop/**
```

`desktop/**` type errors are pre-existing in this environment: the Desktop app's Electron
dependencies are not installed at the repo root, and `lib/desktopHost.ts` conflicts with
those declarations. None of the files changed for this release produce TypeScript errors.

### Runtime — Android 13 (API 33) x86_64 emulator

Google APIs image, headless, swiftshader GPU, audio device disabled. The app was pointed at
a local HTTP origin serving the bundled listener UI plus a 10-minute WAV at `/live.mp3`,
which exercises the same "Studio on your network" code path a LAN Studio uses.

| Check | Result | Evidence |
| --- | --- | --- |
| Fresh install of the signed release APK | Pass | `adb install` → Success; app starts to the FREQ listener UI |
| Bundled UI renders, branding intact | Pass | Screenshot of Home with FREQ header, categories, bottom navigation |
| Local-only state explains missing server | Pass | Banner: "Local listening only: this build has no FREQ server…" |
| JS bridge attached | Pass | "Listener settings" row renders only when `window.FreqNative` exists |
| Settings screen (Studio Wi-Fi address) | Pass | `SettingsActivity` opens, saves the address, app reloads from it |
| Native playback starts | Pass | `requestAudioFocus` from ExoPlayer, `AudioTrack` delivering frames |
| Playback state mirrored into the UI | Pass | UI switches to the pause control while the native session plays |
| Background playback | Pass | Home pressed; session `state=3` with position advancing 12s → 22s → 37s |
| Screen off during playback | Pass | Power key; playback continued (position 36.9s and advancing) |
| Media notification | Pass | Transport category notification on channel `freq_playback`, title/artist, pause, scrubber |
| Transport controls (headset/Bluetooth path) | Pass | `cmd media_session dispatch pause` → `state=2`, `play` → `state=3` |
| Bluetooth metadata forwarding | Pass | Bluetooth `AudioMediaPlayerWrapper` receives our playback state and metadata updates |
| Media button session ownership | Pass | `Media button session is com.tmbcworks.freq.listener` |
| Media session metadata | Pass | `description=Studio on your network`, artist `local-host`, item id 0 |
| Back button | Pass | Returns within the web history, then leaves the app (existing handler) |

### Not verified — no hardware, no deployment

- **Physical Android device.** None is available in this environment; only an emulator ran.
  Screen sizes, real audio output, real Bluetooth pairing, Doze behaviour and OEM
  background restrictions are untested on hardware.
- **Android Auto head unit / Desktop Head Unit.** The browse tree, `automotive_app_desc`
  declaration and media session are in place and the system media browser resolves the
  service, but Auto discovery and in-car browsing were not tested on a head unit or DHU.
- **Production backend, accounts and live stations.** No FREQ deployment is reachable from
  this environment (`freq.pages.dev` is an unrelated site; `freq.radio` does not resolve).
  Neon connectivity, sign-in, session persistence and cloud station playback are therefore
  **not tested** in this build — the APK verified here was built with
  `FREQ_ALLOW_LOCAL_ONLY=1` and carries no API base.
- **Upgrade from 1.3.2.** Impossible by design: the signing key was rotated.
- **GitHub Release / workflow run.** No `gh`/`GITHUB_TOKEN` in this environment, so the
  workflow was not executed and nothing was published.

## Known issues

1. The system's media-resume browser (`com.android.systemui`) logs
   `No root for client` and gives up, on both a cold and a warm service. Playback,
   notification and session control are unaffected. This is the legacy
   `MediaBrowserService` path that a car head unit may also use, so Android Auto browsing
   stays unverified until it is tested on a head unit.
2. Automated taps on the notification's pause button did not register under `adb` input
   injection on the emulator; the same transport commands sent through the media session
   did pause and resume. The button renders and is wired to the session.
3. A local test file is finite; loop/`EXT-X` live behaviour against a real Studio
   `/live.mp3` was not exercised here.
4. Live/off-air badges come from `/api/live`, which returned 404 on the test origin, so the
   station showed "OFF AIR" while the test stream played.

## Blockers and how to clear them

| Blocker | Impact | Resolution |
| --- | --- | --- |
| No reachable production FREQ deployment | Catalog, sign-in and cloud stations cannot be verified or shipped in this APK | Deploy the Worker/Pages app, then set repository variable `FREQ_API_BASE` to its origin and run the workflow |
| Workflow not executed, nothing published | No Actions artifact, no GitHub Release, no public download link | Push the branch, set the `FREQ_ANDROID_*` secrets and `FREQ_API_BASE`, run *FREQ Listener Android* with **publish** enabled |
| No physical device | Hardware-only checks unverified | Install `releases/FREQ-ANDROID-1.3.3.apk` on a phone, then repeat the matrix above |
| No head unit / DHU | Android Auto unverified | Run the Desktop Head Unit against this APK |

## Install / upgrade

1. Because the signing key changed, **uninstall FREQ 1.3.2 first** (accounts, stations and
   follows live on the server, so nothing is lost).
2. Install `FREQ-ANDROID-1.3.3.apk` and allow installs from this source.
3. Optional, for a Studio on the same Wi-Fi: **You → Listener settings → FREQ Host Studio on
   WiFi**, paste the address the Studio shows, save.
4. Grant the notification permission when asked on the first play, so the media
   notification and lock-screen controls appear.

Verify the download before installing:

```
sha256sum FREQ-ANDROID-1.3.3.apk
# 1c5a15ea55f4e2df78662b4394899c6f921452b1fd491880c263c441e871885d
```
