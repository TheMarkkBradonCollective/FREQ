# FREQ 1.4.22 — full checklist gap closure and fresh apps

FREQ 1.4.22 closes the open gaps from the master checklist (Lists H, I, J, M, N, P, Q, R, S, T) and rebuilds every app with the same black and faded green `#8fae7b` design. Android `versionName` is 1.4.22, `versionCode` 39, package `com.tmbcworks.freq.listener` unchanged.

## Web and shared UI

- **H2 expand the same element:** a station card morphs into the station hero through the View Transitions API (`lib/viewTransition.ts`, `StationCard.tsx`, `StationListenerView.tsx`). Reduced motion skips the transition.
- **H6 stage the focus:** every sheet, dialog and invite overlay sets a focus-stage state and dims the page behind it (`lib/focusStage.ts`, `ShareSheet.tsx`, `NowPlayingScreen.tsx`, `App.tsx`).
- **J5 layered shadows:** three soft green-black shadows on panels, buttons, sheets and the orb (`styles.css`).
- **J9 masked scroll edges:** long lists, chat, song requests and the library fade at the top and bottom edges (`styles.css`, `ChatPanel.tsx`, `NotificationsView.tsx`, `SongRequestBoard.tsx`, `DeskLibraryPanel.tsx`).
- **P3 type scale:** six sizes only (12, 14, 16, 20, 28, display clamp 40–60 px). Old one-off px labels map to the nearest step (`styles.css`).
- **P4 full-bleed hero:** the home, desktop and tablet heroes run edge to edge behind the top content using real live station art (`FreqHero.tsx`, `DesktopHome.tsx`, `TabletHome.tsx`, `styles.css`).
- **P5 layered glass:** only the hero info chips use translucent blurred panels, over the station art — glass has a reason.
- **P6 ambient light:** the scene light matches the faded-green palette, with a cool edge on the far side.
- **S3 menu grows from the trigger:** the mobile More button expands a full page menu from its own origin (`TopNav.tsx`, `styles.css`).
- **S4 swipe between tabs:** swipe left or right on phone tab pages (`lib/touchGestures.ts`, `App.tsx`). Sliders, swipe rows, shelves and inputs opt out.
- **S6 search at the bottom:** the phone bottom bar has a Search tab (`BottomNavigation.tsx`).
- **S7 push-over drawer:** the mobile menu button pushes the shell right to reveal pages and stations instead of covering it (`App.tsx`, `styles.css`).
- **S8 long-press shortcuts:** press and hold a station card for quick actions (Listen now, copy station link) (`lib/useLongPress.ts`, `StationCard.tsx`).
- **S9 collapsing title:** the page title condenses into the header after scroll (`TopNav.tsx`, `App.tsx`, `styles.css`).
- **S10 swipe back anywhere:** swipe right from the left edge to go back a step, respecting reduced motion and inner controls (`lib/touchGestures.ts`, `App.tsx`).
- **M2 own icon set:** `components/FreqIcons.tsx` replaces the Lucide pack with 66 hand-built 24 px radio-hardware icons (square caps, mitred joins). `lucide-react` is removed from the dependencies.

## Speed (R3)

- First-load JavaScript fell from **883.67 kB (251.35 kB gzip)** to **427.50 kB (130.47 kB gzip)**: `DeskPage`, `StationListenerView`, desktop and tablet homes, charts, history, following, DJ, co-host, staff, account and billing load on demand.
- `GET /api/stations` batches team on-air fields into four queries for the whole live catalog instead of several queries per station (`functions/api/team.ts`, `functions/api/[[path]].ts`).
- The worker reads relay status for all stations in parallel (`worker/index.ts`).
- New indexes speed up real-play charts and live catalog reads: `db/migrations/20261230_perf_indexes.sql`, also in `db/schema.sql`.

## Apps rebuilt from the same bundle

- **Android APK:** signed with the same signing setup, `FREQ-ANDROID-1.4.22.apk`, `versionCode` 39, package `com.tmbcworks.freq.listener` unchanged so it installs over 1.4.21. Built by `.github/workflows/release-all.yml`.
- **FREQ Studio for Windows:** `FREQ-Studio-1.4.22-Setup.exe` and `FREQ-Studio-1.4.22-Portable.exe` (NSIS + portable, same `latest.yml` auto-update feed). Built by `.github/workflows/release-all.yml`.
- **FREQ Studio for Chromebook:** the installable `/desk` app is live with the new bundle, and the release now carries `FREQ-Chromebook-1.4.22.zip` (built shell, manifest, service worker and icons) from `scripts/package-chromebook.sh`.

## Checks

- Shared and desktop tests: **386 pass**, 0 fail, including `shared/gapClosure.test.ts`.
- Root build passes; functions typecheck passes (does not run locally in the release job — the GitHub Actions build-android/build-windows/build-chromebook jobs run the platform builds).
- Live site verified after push.

## Still needs real hardware

No Android phone, Windows laptop or Chromebook is attached to the build machine. Check on hardware: the new icons, hero scene and glass chips, swipe between tabs and edge back, long-press station actions, push-over drawer, APK update over 1.4.21, Windows installer/auto-update and Chromebook install from `/desk`.
