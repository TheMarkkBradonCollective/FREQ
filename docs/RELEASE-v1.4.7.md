# FREQ Studio 1.4.7 — black and faded-green redesign

FREQ 1.4.7 is the production redesign: black and near-black charcoal surfaces with one faded, muted green accent. The blue and orange are gone from the Studio app, the Windows installer art, the website and the Android shell. The layout follows a music-first, last.fm-style shape: sidebar sections, a feed of what is playing, listening history, charts, following activity, station/DJ pages and a profile with stats and top tracks.

All 1.4.6 features are kept: 54 controller profiles, Learn, Live (On Air/Host/Setup), DJ, Sound, Audience and Station tabs, one-screen Live and DJ, full screen, instant track analysis, Lite/Full speed modes, Go Live, streaming and auto-update.

## One shared theme

`shared/freqTheme.ts` is the single source of the palette:

- Black `#080a08`, background `#0b0d0b`, sidebar `#0e110e`, cards `#121612` / `#171c17`, hover `#1d241c`.
- Borders `#252c24` / `#384235`, text `#e7ece4`, muted `#9aa394`, faint `#6e776b`.
- Accent `#8fae7b`, bright `#adc899`, dim `#6e8a5e`, deep `#2a3725`, ink `#0b100a`; muted rose `#b58f8f` only for destructive/error.

`installFreqTheme()` injects the same CSS variables into the website (`index.tsx`) and FREQ Studio (`desktop/src/main.tsx`). `desktop/src/tokens.css` and the site's Tailwind `@theme` map the same values.

## What was removed

- Every blue, cyan, orange, yellow and neon-lime brand colour across site components, desktop CSS/TSX/canvas colours (waveforms, ProWave bands, deck tags, meters, pad colours, chat, status chips, icons, logo) and Android resources.
- Glass blur, aurora backgrounds, glow rings, pulsing live shadows, 3D tilting cover walls and heavy shadows on the site and in Studio. `installFreqTheme()` and `desktop/src/production-147.css` turn blur off globally.
- Emoji-coloured chat reactions (`🔥 ❤️ 💯 👏`) are replaced by monochrome symbols (`+1 ♥ ★ ♪`) that inherit the faded green theme.
- Old blue/orange installer icon and default Electron window icon.

## What changed

### Website (last.fm-style layout)

- **New desktop sidebar** (`SideRail`): Listen sections (Home, Browse, Charts, History, Following, Profile) and a live Stations list with listener counts and on/off-air state.
- **Home feed** (`FeedPanels`): Playing across channels (live stations with current track and listener count) and Recently played from real history.
- **Charts page**: Top tracks and top artists for 7 / 30 / 90 days, real play counts and station names.
- **History page**: Recently played from the station API, filter by station, "My plays" from this device.
- **Following page**: followed stations, live first, with their recent plays and activity.
- **Station page**: listening stats panel (plays, listeners, unique listeners, top tracks, recent plays) on the About/Show tabs; plays are recorded when a listener tunes in.
- **DJ page**: host header, show notes, live state and real listening stats; open from the `@host` link on a station page.
- **Profile page** (`ProfileStats`): account stats from the station API plus this device's top tracks and recent plays.
- **Public landing page** (`SiteLanding`): black/faded-green hero, real live station list from the catalog, feature panels, Open FREQ / Create a profile. It shows once for signed-out web visitors and is skipped for `?app=1`, `?station=`, bundled/desktop shells and after entering.
- **Phone layout**: bottom nav becomes Home, Charts, History, Following, You; cards stack into one dense feed.
- **Backend**: new `station_plays` table (`db/migrations/20261223_listening_history.sql`, also in `db/schema.sql`), endpoints `GET/POST /api/history`, `GET /api/charts`, `GET /api/station-stats`, `GET /api/profile-stats`. `POST /api/stations` records a deduped play when Studio publishes `currentTrack`. The API ensures the new table exists on first history use, so the release does not need a manual DB step; if that fails, history endpoints return empty data instead of blocking station updates.

### FREQ Studio app (Windows exe)

- Rewritten `desktop/src/tokens.css` with the shared palette and legacy token names remapped to faded green (including deck A/B/C/D shades).
- All desktop CSS and TSX hard-coded colours mapped to black/charcoal/faded green/muted rose, including `ProWave`, `Waveform`, `Meter`, `Desk`, `DjLibrary`, deck tags, production cards and artwork palette.
- New `desktop/src/production-147.css` loaded last: charcoal surfaces, flat panels, tight radii, faded-green focus/scrollbars, no blur/glow. It keeps `speed-146.css` and Lite mode (`html.freq-lite`) in charge of effects.
- New `FreqMark` logo mark on the Studio landing screen and window icon from `desktop/build/icon.ico`.

### App icon, installer art and Android

- New FREQ mark: black rounded tile, thin faded-green ring with four signal bars.
- Generated with `scripts/make-icons.mjs` into `desktop/build/`: `icon.ico` (16, 24, 32, 48, 64, 128, 256 px), `icon.png` and sizes, `installerSidebar.bmp` / `uninstallerSidebar.bmp` (164×314, black with faded-green waveform, mark and FREQ STUDIO lettering), `installerHeader.bmp` (150×57).
- `desktop/package.json`: `win.icon`, NSIS `installerIcon`, `uninstallerIcon`, `installerHeaderIcon`, `installerSidebar`, `uninstallerSidebar`; `icon.ico` is packed into `resources`; `BrowserWindow` uses it for the main and popout windows. `signAndEditExecutable` is now `true` so the Windows runner edits the exe icon and metadata with rcedit (the old `false` skipped this).
- Android: adaptive foreground redrawn as the ring + four bars in `#adc899` on `#080a08`; status bar/navigation/window background `#0b0d0b`; launcher/inline WebView fallback colours use the shared palette.

### Version

- Studio desktop `1.4.7`, Android `versionName 1.4.7`, `versionCode 24`.

## Screenshots (new look)

Screenshots were captured from the running site build on a 1440×900 desktop viewport and 390×844 phone viewport, using a local mock of the new API responses for realistic station/chart/history rows (the mock server and mock data are not part of the product; removed before commit).

![Landing page (desktop)](../shots/1.4.7/01-landing-desktop.png)

![Home feed with sidebar, playing across channels and recently played](../shots/1.4.7/02-home-desktop.png)

![Charts: top tracks and top artists](../shots/1.4.7/03-charts-desktop.png)

![History: recently played](../shots/1.4.7/04-history-desktop.png)

![Following: stations and their recent plays](../shots/1.4.7/05-following-desktop.png)

![Profile: stats, top tracks and top artists](../shots/1.4.7/06-profile-desktop.png)

![Station page: listening stats, top tracks and recent plays](../shots/1.4.7/07-station-stats-desktop.png)

![DJ / host page with listening stats](../shots/1.4.7/08-dj-desktop.png)

![Phone home feed](../shots/1.4.7/09-home-phone.png)

![Phone charts](../shots/1.4.7/10-charts-phone.png)

## Checks done here

- `npm run build` (site, Vite) passed.
- `npx tsc --noEmit --skipLibCheck --moduleResolution bundler --module esnext --target es2022 --lib es2022,dom --types @cloudflare/workers-types "functions/api/[[path]].ts"` passed.
- `npm --prefix desktop run build` passed.
- `npx tsc --noEmit -p desktop/tsconfig.json` passed.
- `node --test desktop/tests/*.test.ts` passed: 91 tests, 91 pass.
- `node scripts/make-icons.mjs` produced the icon/installer files; the 256 px icon was viewed and is the new mark.
- `electron-builder --win --x64 --dir` loaded the new icon/NSIS config and copied `resources/icon.ico`; the Linux box has no wine, so the rcedit step (`signAndEditExecutable: true`) could not run here. It runs natively on the Windows runner in the release workflow.
- Website screens used in the screenshots were visually checked for look: black/charcoal surfaces, faded-green accents, no blue/orange, flat panels, dense sidebar/feed/tables, phone bottom nav, desktop layout without sidebar.
- Release workflow `Release all (full platform)` run 51355813772 on main: resolve, bump, build-windows, build-android and publish all succeeded. The first Android attempt hit a transient Maven Central `429 Too Many Requests`; the rerun built `assembleRelease`, verified the signed APK and published the release. The Windows job ran rcedit with the new `icon.ico` and NSIS art.
- Production site deploy checked: `https://freq.themarkkbrandoncollective.workers.dev/` serves the new bundle with `#8fae7b` / `#adc899` in CSS and JS and none of the old blue/orange hex values. `GET /api/charts?days=7` and `GET /api/history?limit=5` returned 200 with a real recorded play (`Geez Mix` on `TheFrequency`), so the `station_plays` table was created in production and history/charts are live.
- Earlier evidence: Electron GUI/audio cannot run on this Linux box (no display/audio libraries); Android Gradle build and Windows installer packaging run in the release workflow.

## Needs a check on the owner's Windows PC

- Run the new Setup installer and confirm the setup window shows the black/faded-green sidebar art and the FREQ ring/bar icon; check the installed FREQ Studio desktop shortcut, taskbar icon and window icon are the new mark.
- Install over 1.4.6 and confirm auto-update offers 1.4.7 from `latest.yml`.
- Open Studio: landing screen shows the new mark; Live, DJ, Sound, Audience and Station tabs and one-screen Live/DJ layouts use black/charcoal/faded green with no blue or orange left in waveforms, meters, pad colours, buttons or status chips.
- Check all 54 controller profiles, Learn, full screen, Go Live, streaming, instant analysis and Settings → Speed and battery (Lite / Full) still work. Lite mode should look flat with no blur/glow.
- On the website: open the landing page, enter the feed, tune in to a live station and check the station stats panel fills; open Charts/History/Following/Profile and confirm the first real plays appear in history and charts after a station publishes a track.

## Release assets

Release `v1.4.7` is published: <https://github.com/TheMarkkBradonCollective/FREQ/releases/tag/v1.4.7> (main commit `af6eed00be`, `chore(release): v1.4.7 full platform artifacts`).

| Asset | Size (bytes) | SHA-256 |
| --- | ---: | --- |
| [FREQ-Studio-1.4.7-Setup.exe](https://github.com/TheMarkkBradonCollective/FREQ/releases/download/v1.4.7/FREQ-Studio-1.4.7-Setup.exe) | 80393433 | `4523585eeeb05d4a09a30744c34dd9fb541f7f2ba69273a1e4cb4fb2e888e92e` |
| [FREQ-Studio-1.4.7-Portable.exe](https://github.com/TheMarkkBradonCollective/FREQ/releases/download/v1.4.7/FREQ-Studio-1.4.7-Portable.exe) | 80171988 | `99d5d54ba5ce95b4be5e20179e772ba4ab9146a516b16024344f09c3055d6319` |
| [FREQ-ANDROID-1.4.7.apk](https://github.com/TheMarkkBradonCollective/FREQ/releases/download/v1.4.7/FREQ-ANDROID-1.4.7.apk) | 14914057 | `36e7458eec143f9c951706cc4242781fa2a3648c9b904c39a1e067e5f010559c` |
| [latest.yml](https://github.com/TheMarkkBradonCollective/FREQ/releases/download/v1.4.7/latest.yml) | 350 | `55ef620afca4cec0904c83dafbf815763396e71d013ac4b0aeeab9a1076ddeba` |

Also attached: `FREQ-Studio-1.4.7-Setup.exe.blockmap` (86193 bytes).

Auto-update feed `latest.yml`: version `1.4.7`, path `FREQ-Studio-1.4.7-Setup.exe`, size `80393433`, release date `2026-12-23T14:28:51.908Z`, sha512 `lTbqHLJj/izE4flUJixxcemOsCfV3H0LKxUePOkPaFnbRJzp2cRLGXRI3S6niaeDyH4G3JtZNzoy8e0gOn297g==` (matches the downloaded Setup exe).

SHA-512 (base64) for the other assets:

- Portable: `clwmzgXIfdQkFeIrzcXk9MhUUZGTp2niCZ+qJY+MlYeBOSVwK8kL4nLwLE8oZsgv7wBvmG+Q2bGZdhQjC9mfCw==`
- Android APK: `BFQDg015jv6paqi4JwgHj1JTpIqQSVuQfaN2HqbIvApppSKUetLig84qpEOk76Gg+iZon2u4wMPrX8iyfSwVUA==`
