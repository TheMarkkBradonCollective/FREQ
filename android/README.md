# FREQ Listener (Android APK)

Mobile listener for FREQ. It ships the listener web UI inside the APK and plays
stations through a native media session, so audio keeps running when the screen
locks or you switch apps.

Not a broadcaster: the listener browses, signs in and plays. Going on air is FREQ
Studio (Windows) only.

## Install

1. Download `FREQ-ANDROID-<version>.apk` from
   [GitHub Releases](https://github.com/TheMarkkBradonCollective/FREQ/releases/latest).
2. Allow **Install unknown apps** for your browser or file manager when prompted.
3. Open the APK and install. Android 10 (API 29) or newer.
4. Check the download first: the release notes publish the SHA-256.

```bash
sha256sum FREQ-ANDROID-1.3.3.apk
```

**Upgrading from 1.3.2 or older:** the previous signing keystore was published in
this repository and has been rotated, so Android will refuse the in-place
upgrade. Uninstall the old FREQ Listener once, then install this APK. Your
account, your station and your follows live on the FREQ server, not on the
device, so nothing is lost.

## What the app does

| Feature | How |
| --- | --- |
| Station discovery | `GET /api/stations` from the same FREQ API the website uses |
| Sign in / sign up | Same accounts, same JWT session as the site (`/api/auth/*`) |
| Playback | Native Media3/ExoPlayer media session, not the WebView |
| Background audio | Foreground `mediaPlayback` service + media session, partial wake lock and high-perf Wi-Fi lock while playing; auto-reconnect keeps the card alive |
| Lock screen / notification | FREQ card with track title, station name, FREQ icon, fade-green theme, play/pause, Stop and swipe-to-stop; tap opens the station |
| Bluetooth / audio focus | Play/pause and Stop buttons; calls/transient interruptions resume after, headphones pulled pause, route loss stops playback |
| Android Auto | Media browser (`MediaBrowserService`) with a Live stations list |
| Studio on WiFi | Optional Studio address in Settings plays `<studio>/live.mp3` |

The WebView renders the interface and asks the native session to play; the play
button, notification, lock screen, Bluetooth buttons and car controls all drive
the same player.

## Background playback (1.4.9)

- Audio runs in the foreground media service, so screen lock, backgrounding,
  another app or task removal do not stop a live show.
- Pause keeps the service and card ready. Stop, swiping the card away, or task
  removal after a pause closes it.
- If the stream drops, the card stays in buffering and playback reconnects with
  backoff (1, 2, 4, 8, then 15 seconds).
- Calls/transient interruptions resume when audio focus returns; pulling
  headphones pauses.

## Tested

What was verified on an Android 13 emulator, what could not be verified without a
physical phone, a head unit or a live FREQ deployment, and every open blocker are
listed in [`docs/ANDROID-RELEASE-1.3.3.md`](../docs/ANDROID-RELEASE-1.3.3.md).
Release 1.4.9 checks and the real-phone checklist are in
[`docs/RELEASE-v1.4.9.md`](../docs/RELEASE-v1.4.9.md).

## Build

The bundled UI is the listener-only web build, and **the API origin must be baked
in at build time** — that is how the APK uses the website's backend and accounts:

```bash
# From the repo root
npm ci
VITE_FREQ_API_BASE=https://<your-freq-site> ./scripts/sync-android-web-assets.sh
cd android && ./gradlew testDebugUnitTest assembleRelease
```

`VITE_FREQ_API_BASE` may also be given as `FREQ_API_BASE`. Without it the sync
script fails on purpose: an APK with no API origin has no catalog and no sign-in.

For a local-only build (bundled UI + Studio WiFi, no accounts), opt in explicitly:

```bash
FREQ_ALLOW_LOCAL_ONLY=1 ./scripts/sync-android-web-assets.sh
```

The script records the origin it embedded in `android/freq-api-base.txt`.

### Signing

Release signing is never stored in the repo. Provide it as
`android/keystore.properties` (git-ignored) or environment variables:

```properties
storeFile=release-keystore.jks
storePassword=…
keyAlias=freq-listener
keyPassword=…
```

| Gradle / properties | GitHub Actions secret |
| --- | --- |
| `storeFile` | `FREQ_ANDROID_KEYSTORE_PATH` (CI decodes `FREQ_ANDROID_KEYSTORE_BASE64` to this path) |
| `storePassword` | `FREQ_ANDROID_KEYSTORE_PASSWORD` |
| `keyAlias` | `FREQ_ANDROID_KEY_ALIAS` |
| `keyPassword` | `FREQ_ANDROID_KEY_PASSWORD` |

Without secrets, `assembleRelease` still produces
`app/build/outputs/apk/release/app-release-unsigned.apk` for inspection, and the
CI workflow fails instead of publishing an unsigned APK.

### Versioning

One platform version for every artifact. Use the bump script so the APK, Studio
and release filenames stay in step:

```bash
./scripts/bump-versions.sh 1.3.3 18   # versionName, then versionCode (must increase)
```

`versionCode` must go up for every release or Android refuses the update.

### CI

`.github/workflows/freq-listener-android.yml` builds, tests, signs and verifies
the APK on every change that can reach the bundled listener, then uploads
`FREQ-ANDROID-<version>.apk` plus its SHA-256. A manual run with
`publish_release` attaches it to the GitHub Release.

## Android Auto

The app is a legitimate **media** app: manifest `MediaBrowserService` intent
filter, `automotive_app_desc` with `<uses name="media"/>`, browsable station list
and full transport controls through the media session. There is no navigation or
Car App Library registration, and nothing tells users to flip developer settings.

What the app cannot do by itself: Google only lists a sideloaded (non-Play)
media app in Android Auto after the user allows unknown sources in Android Auto's
developer settings. That is a Play-distribution restriction, not an app bug. To
ship FREQ in cars without that step, FREQ has to be published on Google Play
with the Android Auto media category. Until then, use FREQ on the phone, over
Bluetooth, which works without any of this.

**Safety:** use the in-car UI only when parked, or let a passenger drive it. Use
the steering-wheel or voice controls while driving.

## Settings

Settings stores the optional FREQ Host Studio WiFi address used for LAN listening.
Leave it blank to use the bundled listener and the FREQ account you sign in with.

```bash
adb shell am start -n com.tmbcworks.freq.listener/.SettingsActivity
```

## Troubleshooting

- **“App not installed” on upgrade:** uninstall the older APK once (signing
  identity changed in 1.3.3), then install again.
- **No stations after sign-in:** the APK was built without `FREQ_API_BASE`. Check
  for the local-only banner at the top of the app; rebuild with the website's
  origin.
- **Playback stops with “Can’t reach this station”:** the stream URL Studio
  published is unreachable. Confirm Studio is on air and that the phone has data.
- **Nothing in a car head unit:** a sideloaded app needs Android Auto unknown
  sources (see above) or Play distribution. Phone + Bluetooth works regardless.
- **Black screen on open:** install the current APK from Releases; the UI and
  fonts are inside the APK.
