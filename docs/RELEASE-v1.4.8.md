# FREQ Studio 1.4.8 — simple channels and live Studio breakdown

FREQ 1.4.8 makes hosting simple: every host/DJ account can own up to three channels, pick which channel to go live on from one big Go Live button on the main page, and see their live channels in one row with listener counts. The station About tab now shows the real Studio breakdown: controller and connection state, DJ name, what listeners hear now, Deck A and Deck B with loaded track, artist, playing/paused, elapsed time, time left, BPM and key, plus the last 5 songs, DJ/show rating, peak listeners this show, show start time and followers.

The 1.4.7 black/faded-green look and everything else stay: 54 controller profiles and Learn, Live/DJ/Sound/Audience/Station tabs, one-screen Live and DJ, full screen, instant analysis, Lite/Full, Go Live, streaming and auto-update.

## How hosting works now

1. **Sign in** with a FREQ account.
2. **Make or pick a channel** — up to three per account. On the site's main page, the Go Live panel and picker list your channels, let you rename or delete off-air channels, and show how many slots are used. In FREQ Studio, the Live page has the same picker and Setup has a Channel row with Change / Rename / Create.
3. **Pick your music** in FREQ Studio (DJ desk or your show library).
4. **Go Live** — the big Go Live button opens the channel picker and asks which channel is going live. The selected channel's name, genre and description are what listeners see; the account handle stays the public host.
5. **Listeners join** from the Live now row on the main page, the station list or a station link. Each channel has its own relay key (`handle` for channel 1, `handle_2`, `handle_3` for extra channels), so two channels can be live under one account without mixing audio or listener counts.

## What changed

### Channels and simpler flow

- `stations` is no longer one row per owner. Each row is a channel with `channel_slot` (1–3) and `relay_key`; `profiles.active_channel_id` remembers the picked channel. Opening a second channel from the site updates the same selection Studio uses.
- New channel API: `GET /api/channels`, `POST /api/channels`, `PATCH /api/channels/:id`, `POST /api/channels/:id/select`, `DELETE /api/channels/:id` (delete refuses a live channel). Creating a fourth channel returns a clear limit message. Publishing with `POST /api/stations` accepts `channelId`; only one channel per owner can be live at a time.
- Website main page: one big **Go Live** button opens the channel picker (create, rename, select, delete off-air, 3-slot count). The picker explains the next step and continues to FREQ Studio / the Studio page. A signed-in host sees the selected channel and a Switch channel button. Signed-out visitors are sent to sign in first.
- Website main page: one obvious **Live now** row shows every live channel with host, genre and listener count; one tap opens and listens. If nobody is live it says so and points to Go Live.
- Create-station flow is one step: name a channel (optional genre/description) and continue to Studio. The Creator Dashboard embeds the same channel picker instead of a fake Go Live button.
- Studio: Live main page and Setup share a channel picker. Go Live always asks which channel to go on air with. Switching channels while live is blocked with a clear "Go off air to switch channels" message. Stream ingest, relay show info, live visual, share links, listener count and heartbeat all use the selected channel's relay key.
- Android listener: native background playback and presence use `relay_key` when present, so extra-channel listeners count on the right channel.

### Live Studio breakdown on the station About tab

- Studio builds a real breakdown from its own desk, engine, mixer, controller and account state and sends it with the current track to `POST /api/stations` every 4 seconds while live (and on the 15-second heartbeat and at Go Live). Fields:
  - `controller`, `controllerConnected` (real MIDI port / detected hardware; otherwise "Keyboard and mouse" and `false`)
  - `djName` (station host/producer name, else account display name / handle)
  - `listenNow` (audible deck by fader and crossfader, mic, or "Nothing playing")
  - `decks.A` and `decks.B`: `title`, `artist`, `playing`, `elapsedSec`, `durationSec`, `timeLeftSec`, `bpm`, `key`
  - `showStartedAt`, `peakListeners` (highest listener count seen this show), `updatedAt`
- `live_breakdown` is stored as JSONB on the channel row. `GET /api/stations` now returns `relay_key`, `channel_slot` and `live_breakdown`; `GET /api/station-stats` returns the normalized breakdown plus `showStartedAt`, `peakListeners`, `relayKey`, `hostName`, `channelSlot`, show rating and followers.
- About tab polls `/api/station-stats` every 4 seconds while open, ticks elapsed/time-left locally each second for playing decks, and shows:
  - Live Studio breakdown: listeners hear now, DJ/host, controller and Connected / Not connected, Deck A and Deck B cards (title, artist, Playing/Paused, elapsed and time left, BPM, key). Off air shows a calm off-air message; live with no report yet shows "Waiting for Studio to report…".
  - Last 5 songs played with title, artist and when.
  - DJ/show rating: average, count and 1–5 star voting (`POST /api/station-rating`, one rating per listener per channel; changeable).
  - Peak listeners this show, show start time (with minutes on air), follower count.
  - Follow button synced to the account (`POST /api/station-follow`), while keeping local follows for guests and the Following page.
- The old hard-coded highlight clips on About were removed.

### API fields added

- `GET /api/channels` → `{ channels: [{ id, name, host, genre, description, relayKey, channelSlot, isLive, selected, listeners, currentTrack, artworkUrl, updatedAt }], activeChannelId, maxChannels: 3 }`
- `POST /api/channels` → `201` with `{ channel, channels, activeChannelId, maxChannels }`; `409` at 3 channels.
- `PATCH /api/channels/:id` (`name`, `genre`, `description`, `host`) and `POST /api/channels/:id/select` → updated channel list. `DELETE /api/channels/:id` → `{ ok, channels, activeChannelId, maxChannels }`; `409` while live.
- `POST /api/stations` accepts `channelId` and `liveBreakdown`; returns `{ ok, channelId, relayKey }`.
- `GET /api/station-stats?station=<id>` adds top-level `followers`, `following`, `rating: { average, count, myRating }`, and station fields `relayKey`, `hostName`, `channelSlot`, `liveBreakdown`, `showStartedAt`, `peakListeners`.
- `POST /api/station-rating` `{ stationId, rating: 1..5 }` → `{ rating: { average, count, myRating } }`.
- `POST /api/station-follow` `{ stationId, follow }` → `{ followers, following }`.
- `GET /api/stations` rows add `relay_key`, `channel_slot`, `live_breakdown`; Worker merges relay status per `relay_key || host_name` and builds each channel's stream/visual links from its relay key.

### Database

- New migration `db/migrations/20261224_channels_breakdown.sql` (also reflected in `db/schema.sql`): drops the one-station-per-owner unique constraint, adds `stations.relay_key`, `stations.channel_slot`, `stations.live_breakdown`, `profiles.active_channel_id`, and creates `station_ratings` and `station_follows`.
- The API ensures this schema once per worker isolate (`ensureChannelSchema`), like the 1.4.7 history table, so production does not wait for a manual SQL step.

### Version

- Studio desktop `1.4.8`, Android `versionName 1.4.8`, `versionCode 25`.

## Screenshots

Captured from the running web build on a 1440-wide desktop viewport against a local mock API with realistic channel and Studio data. The mock server is temporary and is not part of the product.

![Main page: Live now row and Go Live channel panel](../shots/1.4.8/main-page.png)

![Go Live channel picker: TheFrequency and Night Shift with create and rename](../shots/1.4.8/channel-picker.png)

![About tab: live Studio breakdown with controller, DJ, listeners hear now, peak, followers and show start](../shots/1.4.8/about-live-breakdown.png)

![About tab: Deck A/B with playing times, BPM, key, last 5 songs and DJ/show rating](../shots/1.4.8/about-songs-rating.png)

## Checks done

- Root website build (`npm run build`): passed.
- Desktop TypeScript (`npx tsc --noEmit -p desktop/tsconfig.json`), desktop build (`npm run build`), desktop tests (`node --test desktop/tests/*.test.ts`): passed (93 tests, including new live breakdown tests).
- API + Worker TypeScript check with `@cloudflare/workers-types`: passed.
- Mock browser check: main page shows the Live now row and Go Live panel; Go Live opens the picker; creating a third channel succeeds and shows 3 / 3; About shows the breakdown, decks, last 5 and rating; clicking 4 stars posts a rating and shows "your vote: 4/5".
- Release workflow `51366761313` (`resolve`, `bump`, `build-android`, `build-windows`, `publish`): all passed. Release `v1.4.8` published at <https://github.com/TheMarkkBradonCollective/FREQ/releases/tag/v1.4.8>.
- Production checked after merge: `https://freq.themarkkbrandoncollective.workers.dev/` serves the new bundle (`assets/index-ChBC4Ueg.js`, contains the Go Live picker and Studio live breakdown strings). `GET /api/stations` returns `relay_key: "thefrequency"` and `channel_slot: 1` for TheFrequency, so the channel schema was applied in production. `GET /api/history?limit=5` and `GET /api/charts?days=7` return `200` with real plays, and `GET /api/channels` without a session returns `401` (route is live).
- Not verifiable on this Linux VM: Electron GUI/audio, Windows installer, real Studio streaming on extra channels and the Android device build. Those are built by the release workflow and need the checks below.

## Needs a check on the owner's Windows PC / a real station

- Install 1.4.8 (or let 1.4.7 auto-update from `latest.yml`) and confirm auto-update and the installer work.
- Sign in on Studio → Live: press Go Live and confirm the channel picker lists TheFrequency plus any extra channels; create a new channel, rename it, pick it and go live.
- Confirm a second channel uses its own relay link (`@handle_2`) and listener count while channel 1 is off air (or switch after going off air). Confirm audio, live visual, share link and `listen_url` point at that channel.
- On the live station page, open About and check the controller name/connected state reflects the real controller, Deck A/B show the loaded tracks, playing state, elapsed/time-left, BPM and key, and Listeners hear now matches what is audible (including mic). Check last 5 songs, rating (signed in and signed out), peak listeners, show start and followers.
- Run the same About check in the Android APK listener (including background playback / presence on an extra channel), and confirm Go Live, all 54 controller profiles, Learn, tabs, one-screen Live/DJ, full screen, instant analysis and Lite/Full still work.
- Keep `TheFrequency` account streaming normally; channel 1 uses the same `handle` relay key as before, so the old stream URL stays valid.

## Release assets

Release `v1.4.8` is published: <https://github.com/TheMarkkBradonCollective/FREQ/releases/tag/v1.4.8> (main commit `735dd850dac07c1740880bf938815fff78fc00ea`, `chore(release): v1.4.8 full platform artifacts`).

| Asset | Size (bytes) | SHA-256 |
| --- | ---: | --- |
| [FREQ-Studio-1.4.8-Setup.exe](https://github.com/TheMarkkBradonCollective/FREQ/releases/download/v1.4.8/FREQ-Studio-1.4.8-Setup.exe) | 80405290 | `706f43822072e2c3d863b94c80c106075a352a4e2eb2bc17e2993d4098f23fce` |
| [FREQ-Studio-1.4.8-Portable.exe](https://github.com/TheMarkkBradonCollective/FREQ/releases/download/v1.4.8/FREQ-Studio-1.4.8-Portable.exe) | 80183816 | `0dc27946160a8a3dfe70356aaa9d8bad6130731d7e8fb7f50b94aeba1374ceeb` |
| [FREQ-ANDROID-1.4.8.apk](https://github.com/TheMarkkBradonCollective/FREQ/releases/download/v1.4.8/FREQ-ANDROID-1.4.8.apk) | 14946581 | `2b14b603083a0f46375aa505aae7bd163fb8ce2cab8bcb3ac38c87cabe63ef8a` |
| [latest.yml](https://github.com/TheMarkkBradonCollective/FREQ/releases/download/v1.4.8/latest.yml) | 350 | `b21798e7742468114174d84fdc08a9fb8a1f20c25ddb60eead417c38b4d6456b` |

Also attached: `FREQ-Studio-1.4.8-Setup.exe.blockmap` (86053 bytes, SHA-256 `7b0756c8490eff2937ed86d695c87fdd6fd38a9e65c74a47ccb7fc837160c512`).

Auto-update feed `latest.yml`: version `1.4.8`, path `FREQ-Studio-1.4.8-Setup.exe`, size `80405290`, release date `2026-12-23T15:20:26.226Z`, sha512 `47EYCh+ZwCO1dOT9ckKbN7aKS729zyRZTUg+du9rtna7i87EN4WfhPPYQfwI4Zh2OcFwRwCoA49UymYJtoBTWA==` (matches the downloaded Setup exe).

SHA-512 (base64) for the other assets:

- Portable: `KV2tsMonPyVRG1N1Bb7YO3pe4y7OyzflW+fNK3xYzcLdz9TGgmIa9+AexmnNcEbNCciQmH+h3Ybq7TvzGMkBJA==`
- Android APK: `IQRNN5zsWHlkH07B7WovMRjNn6lnI43l2/V85x1fhfu2sk5lid/MaRMtd9+QWETqHeOvMtInZKqG8yDurYp3SQ==`
- latest.yml: `EEjQ8JY6zNkW2+1FzR3qIuvU9WdUbTdvAlyllV6lR/JrELULIrf3AddpPIRZi65DG0cto0IqTvGH4Ot/krCEEA==`
