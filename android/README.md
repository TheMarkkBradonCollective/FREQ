# FREQ Listener (Android APK)

Mobile listener app for FREQ: bundled web UI, tuned for phone and **in-dash use** when your head unit supports Android Auto projection from your phone.

## Install

1. Build or download the release APK (see below).
2. Install on your Android phone (enable “Install unknown apps” for your browser/files app if prompted).

## In-dash / car display

FREQ registers as a **media** Android Auto app and exposes a car launcher entry, using the same integration pattern as modern third-party in-car Web apps:

1. On your phone, open **Android Auto** settings (search in Settings).
2. Scroll to **Version** and tap it **10 times** to unlock developer mode.
3. Open the **⋮** menu → **Developer settings**.
4. Enable **Unknown sources** (required for apps outside the Play Store catalog).
5. Connect USB or wireless Android Auto, then launch **FREQ** from the car app list.

**Safety:** Use only when **parked** or have a **passenger** operate the app. Do not use the UI while driving.

**Apple CarPlay note:** This package is an **Android APK**. CarPlay dashboards paired with an **iPhone** need a separate iOS app (not included here). Android phones use **Android Auto** for in-dash projection with this build.

## Build APK

```bash
# From repo root — embeds the latest web listener UI
chmod +x scripts/sync-android-web-assets.sh
./scripts/sync-android-web-assets.sh

cd android
./gradlew assembleRelease
```

Release APK: `android/app/build/outputs/apk/release/app-release.apk` (signed with the repo **beta** keystore for sideload installs).

If install fails with **App not installed**, uninstall any older FREQ Listener APK first (signature or version mismatch), then install again.

## Settings

The app opens the listener packaged in the APK. Settings can optionally store a FREQ Host Studio WiFi address. Leave that blank.

Open settings via `adb`:

```bash
adb shell am start -n com.tmbcworks.freq.listener/.SettingsActivity
```

## Troubleshooting

- **“FREQ could not load” / a page about a link:** Install the latest **`releases/FREQ-{version}.apk`** from [GitHub Releases](https://github.com/TheMarkkBradonCollective/FREQ/releases/latest) (same version as Studio/DJ). Older builds asked WebView for `appassets.androidplatform.net` and then looked up `assets/index.html` instead of `assets/freq-web/index.html`. If you saved a Studio address, open settings and tap **Use the app on this phone**.
- **Black screen on open:** Install the current platform APK from Releases. The UI, CSS, and fonts are inside the APK.
- **App missing on car screen:** Confirm Unknown sources in Android Auto developer settings, reconnect USB, try launching a navigation app once then FREQ.
- **No audio:** Grant microphone permission if a station uses live input; check volume and Bluetooth routing on the head unit.
