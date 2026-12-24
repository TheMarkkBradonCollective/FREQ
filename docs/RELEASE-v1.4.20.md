# FREQ 1.4.20 — Listener-only Android app + Hosting request flow

FREQ 1.4.20 makes the Android APK a listener app only. One account, one UI: no listener/creator switch, no creator tab, no Studio or broadcaster screen, no host tools, no Go Live button and no start-show control. Shows run only in FREQ Studio for Windows (Setup exe) and FREQ Studio for Chromebook. The black and faded green look and Now Playing screen are unchanged. Website UI and Electron source files are untouched.

## Android listener app

- **One UI:** the bundled listener build drops the Chromebook desk (`DeskPage`), co-host console and billing plan cards, and keeps the listener tabs: live stations, charts, history, following, profile, search, station page, chat, reactions, song requests, voting and notifications.
- **Host route guard:** native `ListenerShellRules` removes host/co-host/console parameters from bundled URLs and sends Studio desk pages and co-host links to the external browser instead of the WebView.
- **Settings → Hosting:** a native Hosting section in listener Settings shows the plain line **“Hosting runs in the FREQ Studio app on a laptop.”**, one **Request to host** button, and the real server status from `/api/hosting`: Not requested, Waiting, Approved or Declined.
- **Request once:** the button is disabled while sending, after the first request, when waiting, when approved, when declined or when signed out. A second tap never sends a second POST. Server `409 already_requested` maps to Waiting and `409 already_approved` maps to Approved.
- **Approved downloads only:** only Approved shows two buttons: **Download FREQ Studio for Windows** (opens the 1.4.20 Setup exe download) and **Get FREQ Studio for Chromebook** (opens the Chromebook Studio page in the browser). The APK never starts or stops a show.
- **Cached status:** the last real server status is cached in shared preferences, paints when Settings opens, and refreshes from the server on open and resume. A failed refresh keeps the cached status and shows a plain error line.
- **Account token:** the native Settings screen reads the same `freq.session` token from the WebView local storage.
- **Owner station settings:** approved owners still reach channel team and song-request switches on their station page. Those settings never start or stop a show, and the owner panel shows the same Studio-app hosting line. The older co-host invite link panel is removed from the APK.

## Wording cleanup (Android and shared)

- The APK bundle build has a hard gate that fails the build if bundled HTML/JS/JSON/CSS/webmanifest contains **Go live**, **Go on air**, **Start show**, **Broadcaster** or **Creator**. Manifest and offline service-worker files are listener-only (`FREQ Listener`).
- Native strings, menus and the bundled listener no longer contain leftover host wording.
- Shared wording in `shared/broadcastLanguage.ts`, `shared/broadcastSession.ts` and `shared/channelTeam.ts` now points hosts to FREQ Studio (for example “Start in FREQ Studio” and “Run the show in FREQ Studio and stop the show”).
- `shared/hosting.ts` adds the Android hosting copy/model (`androidHostingUi`) and updates the Windows Studio download URL to the 1.4.20 Setup exe.

## Tests and build

- Shared tests: **204 pass** (`node --test shared/*.test.ts`), including new `shared/androidHosting.test.ts` and updated channel-team wording assertion.
- Desktop tests: **159 pass** (`node --test desktop/tests/*.test.ts`).
- Android unit tests: **42 pass** (`./gradlew testDebugUnitTest`), including 16 new tests in `HostingControllerTest`, `HostingRulesTest`, `ListenerShellRulesTest` and `NoHostControlsTest` (request once, status mapping, approved-only downloads, no host controls, bundled listener wording gate).
- Desktop TypeScript check: **pass** (`npx tsc --noEmit -p desktop/tsconfig.json`). Desktop build: **pass** (`npm --prefix desktop run build`). Root build: **pass** (`npm run build`).
- Release workflow builds FREQ Studio Setup exe + Portable exe and the signed Android APK (version 1.4.20, versionCode 37) from `main`.

## Still needs a real phone

No Android phone, tablet, head unit or Android Auto hardware is attached to this build machine. Check on a real phone: the native Settings Hosting section against a real signed-in account (request once, waiting/approved/declined status, both download links opening the browser), WebView account token handoff into Settings, station owner settings line, listener tabs/playback/Now Playing, notifications and Android Auto/Bluetooth behavior. No Windows laptop is attached either; the Setup and Portable exe files are built by the release workflow but not installed here.
