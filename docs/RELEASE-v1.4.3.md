# FREQ Studio 1.4.3

FREQ Studio 1.4.3 makes the app much lighter and fixes the Windows slowdown, adds the Studio live view and live visuals for listeners, keeps the PC awake on air, and adds native listener presence to the Android app.

## Size: 1.4.2 to 1.4.3 (measured)

| Item | 1.4.2 | 1.4.3 | Change |
| --- | --- | --- | --- |
| `FREQ-Studio-1.4.3-Setup.exe` | 102,006,289 B (102.0 MB) | 80,890,106 B (80.9 MB) | -21.1 MB (-20.7 %) |
| `FREQ-Studio-1.4.3-Portable.exe` | 101,778,015 B (101.8 MB) | 80,662,294 B (80.7 MB) | -21.1 MB (-20.8 %) |
| Installed folder (`win-unpacked`) | 343,188,188 B (343.2 MB) | 261,846,741 B (261.8 MB) | -81.3 MB (-23.7 %) |
| Bundled `ffmpeg.exe` | 82,797,568 B (82.8 MB) | 2,479,616 B (2.5 MB) | -80.3 MB (-97.0 %) |
| `app.asar` | 3.64 MB | 2.66 MB | -27 % |

What changed:

- FREQ now ships its own small Windows FFmpeg 6.1.1 build with only what Studio uses: MP3 encoding (libmp3lame), raw PCM pipe input/output, DirectShow audio capture and device listing. The full `ffmpeg-static` binary was 82.8 MB and was the largest file in the installer.
- NSIS installer uses maximum compression.
- Removed the duplicate `controllers/` copy from `app.asar` (it already ships in `resources/controllers`).
- Source maps are excluded and only `ffmpeg.exe` is unpacked from the archive.
- Electron ships only the `en-US` locale.

## Windows slowdown with a DDJ-RB: cause and fix

The real cause of the slow feel in 1.4.2 was the controller poll in the main process. `useControllerLink` called `scanControllers()` every 3.5 seconds. On Windows, every call ran all of this again:

- FFmpeg DirectShow audio device enumeration (`ffmpeg -list_devices`),
- PowerShell MIDI port scan (CIM + `Add-Type`),
- PowerShell scan of installed DJ driver registry keys.

That is about 51 heavy child processes per minute while the app is open, with or without a controller. The UI thread also re-rendered when the device list came back every 3.5 seconds.

In 1.4.3:

- The main process caches each device layer: audio devices 60 s, MIDI ports 60 s, DJ drivers 5 minutes. A stale cache refreshes in the background and returns the last good snapshot at once.
- The 3.5 s poll asks for the cached snapshot (`getDevices(false)`); only a manual scan or a device change forces a fresh scan (throttled to 4 s).
- The first device scan waits 1.5 s after startup, so the window opens without waiting for FFmpeg/PowerShell.
- The controller list only updates React state when the matched device signature changes.
- Heavy device scans drop from about 51 child processes per minute to about 2-3 per minute.

Streaming, controller support and auto-update are unchanged. Device snapshot caching does not affect MIDI notes or audio.

## Startup, CPU and memory

The size and process-count numbers above are measured. The Windows-only numbers (time to usable, idle/playing CPU and RAM with the DDJ-RB on the owner PC) could not be measured in this Linux build environment: no Windows, Wine or root access is available here. Install 1.4.3 on the Windows PC and compare against 1.4.2.

Live station page check in a headless Chromium browser: page load to usable was 103-295 ms and JS heap was 3.4-5.2 MB.

## Studio live view and live visuals

- While on air, Studio sends the current song and controller activity to the Worker relay every 4 seconds. Listeners see "Now playing" and "Studio live: <activity>" on the station page and in the Live tab.
- New "Live visual" panel on the Studio Station screen: upload a picture (PNG, JPG, WebP), GIF or short video (MP4, WebM, up to 12 MB). Listeners see it on the station page. Remove it with one click.
- The station JSON now includes `current_track`, `controller_activity`, `visual_url` and `visual_type`.

## PC stays awake on air

Studio starts Electron `powerSaveBlocker` with `prevent-display-sleep` when stream state is starting, live or stopping, and stops it when off air. A live show will not be cut off by the screen or PC sleeping.

## Android listener app 1.4.3 (versionCode 20)

- The native media player now sends listener presence pings every 5 seconds while playing, and a leave message on pause or stop. The listener count works with the screen off and in other apps.
- The WebView presence ping is skipped when the native player is active, so one phone counts as one listener.
- The APK builds with the release workflow and is signed; `FREQ-ANDROID-1.4.3.apk` is attached to the release.

## Profile handle

- The account profile handle can be changed in site Account settings and in Studio Station settings. Rules: 3-20 letters, numbers or underscore, unique.
- TheFrequency profile handle is now `thefrequency` (was `themarkkbrandoncolle`).

## Auto-update

- The release workflow now includes `latest.yml` and `FREQ-Studio-1.4.3-Setup.exe.blockmap` in the release and in `releases/`.
- 1.4.2 checks `latest.yml` on GitHub Releases and sees version 1.4.3 with the Setup file, size 80,890,106 B and matching sha512. Install 1.4.3 by hand once from 1.4.2 if the in-app prompt does not appear, then later releases update themselves.

## Files

- `FREQ-Studio-1.4.3-Setup.exe` (recommended; auto-update uses this file)
- `FREQ-Studio-1.4.3-Portable.exe`
- `latest.yml` and `FREQ-Studio-1.4.3-Setup.exe.blockmap` (used by auto-update)
- `FREQ-ANDROID-1.4.3.apk` (Android listener)

## Needs a check on the owner's Windows PC

- Go Live with the minimal FFmpeg build and DirectShow capture (the same build's minimal Linux version was verified to encode PCM to MP3; Windows DirectShow capture is in the build but was not run here).
- Real DDJ-RB LEDs, meters and jog feel.
- Actual startup time, CPU and RAM numbers on the PC.
- In-app auto-update prompt from 1.4.2 to 1.4.3.
