## FREQ 1.3.3

Version 1.3.3 ships FREQ Listener (Android) and a rebuilt FREQ Studio (Windows).
The website API and the Neon schema are the same for both, so they share one
catalog and one set of accounts.

### FREQ Studio (Windows) 1.3.3

- **New backend.** Studio now signs in and publishes its station through the
  FREQ API (`VITE_FREQ_API_BASE`, `/api/auth/signin`, `/api/stations`) instead of
  Supabase. `VITE_FREQ_API_BASE` is baked in at build time; the release workflow
  passes it from the `FREQ_API_BASE` repository variable.
- **Radio only.** The video desk and the whole video studio are removed: no
  video tab, no scenes or sources, no camera capture, no video master fader.
  Extended now adds Broadcast and Digital only. Old saved stations that contain
  video data still open; the video data is ignored.
- New Studio app id: `com.tmbcworks.freq.studio`.

### Android listener

- **Audio is no longer played by the WebView.** Playback now runs in a native
  media session (Media3/ExoPlayer) inside a foreground service. This is what
  makes the following work, which the previous APK could not do:
  - background playback when the screen locks or you switch apps
  - lock-screen and notification play/pause controls
  - Bluetooth and headset media buttons, and pausing when headphones disconnect
  - audio focus handling (calls, other apps) and noisy-route handling
  - recovery and retry on network drops (8 automatic retries, then a clear error)
- **Android Auto** now uses a real media browser (`MediaBrowserService`) with a
  browsable "Live stations" list and transport controls. The previous build
  registered Car App Library navigation categories, which never made FREQ
  eligible as a media app.
- **The bundled listener uses the website's backend.** The previous build shipped
  a bundle with no API origin, so it had no live catalog and no sign-in. The
  build now requires `FREQ_API_BASE` and fails rather than shipping a bundle
  that silently lost its backend.
- **Microphone permission removed.** The listener never captures audio; the APK
  no longer requests or auto-grants `RECORD_AUDIO`.
- **Station list refresh** every 15 seconds in the web UI, and the native browser
  reuses the same `GET /api/stations` response (cached for offline browsing).
- Proper loading, offline and error states: buffering indicator, "can't reach
  this station", "this station isn't streaming", and a local-only banner when a
  build has no FREQ server.

### Security

- The Android signing keystore was published in this repository (with its
  password in `build.gradle.kts`). It has been removed, the signing identity has
  been rotated, and signing now comes from GitHub Actions secrets.
- **Upgrade note:** because the old key was public, it cannot be trusted for new
  releases. Uninstall the previous FREQ Listener once and install this build.
  Accounts and stations live on the FREQ server, so nothing is lost.

### Downloads (v1.3.3)

| File | Description |
| --- | --- |
| `FREQ-ANDROID-1.3.3.apk` | FREQ Listener for Android 10+ |
| `FREQ-Studio-1.3.3-Setup.exe` / `-Portable.exe` | FREQ Studio (radio only, Neon + Cloudflare backend) |

SHA-256: `1c5a15ea55f4e2df78662b4394899c6f921452b1fd491880c263c441e871885d`

Build output, the emulator test matrix, known issues and the open blockers are
recorded in [`docs/ANDROID-RELEASE-1.3.3.md`](ANDROID-RELEASE-1.3.3.md).
