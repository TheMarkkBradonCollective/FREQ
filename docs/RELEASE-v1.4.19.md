# FREQ 1.4.19 — Full session saving + real offline practice

FREQ 1.4.19 makes Studio a complete practice desk with no internet and saves a full DJ session locally and to the signed-in account. It keeps the soft lights, channel team, audio routing, native WASAPI output and every existing feature from 1.4.18.

## Full session saving (local first, then account)

- **Saved items:** loaded track per deck with its playhead position, cue point, hot cues, memory points, loops, BPM/beat-grid (`downbeat`) edits, key, deck settings (pitch, trim, EQ, filter, fader, crossfader assign, PFL, key lock, semitones, sync, slip, pad mode, FX send), mixer settings (crossfader curve, master, quantize, master deck, mic on/gain, pitch range), beat FX type/beats/wet/hold, audio output and monitoring routing (cue mix/level/split cue/master cue, outputs, latency, WASAPI mode, mic routing), controller mapping profiles and calibration, crates and prepare list, playlists/stations, layout and personal interface settings (screen, extra decks, accent, team toggles, performance mode), and desk light settings. Lighting presets attach to the lights item when presets exist (currently the setting is on/off + Soft/Bright level; `presets` is stored empty for forward compatibility).
- **Named sessions:** “My practice session” always exists and autosaves. DJs can name and save any number of extra sessions, restore any of them, and delete named ones.
- **Autosave and crash safety:** Studio captures the live desk every 4 seconds and again on window close, page hide or tab hide. Unchanged items keep their old edit time; only changed items get a new timestamp.
- **Local source of truth:** the session library is kept in local storage (`freq.sessions.v1`). Preferences are still written through their existing stores, and restoring a session hydrates the real stores and audio engine, not a temporary React copy.
- **Account sync:** when online and signed in, Studio syncs through `/api/studio-sessions` (one library per account; the API creates the `studio_sessions` table automatically and `db/migrations/20261227_studio_sessions.sql` keeps schema history). Sync happens at launch, after saving, at most every 12 seconds during autosave, and on reconnect.
- **Conflict handling:** merge is per item. The newest edit wins each item. Newer local work is never overwritten, and a failed upload keeps the merged local copy so it retries later. If both sides changed the same item since the last sync, Studio shows one plain line and keeps the newest edit. Newer account edits for the active session are placed back on the desk after sync (never during a live show) so the next autosave cannot overwrite them.
- **Sessions panel:** the header has a **Sessions** button. It shows every session, the plain sync/save state, “Save as new session”, “Save current”, “Sync now”, and Restore/Delete actions.

## Offline practice mode

- Studio opens and plays with no internet: decks, mixer, FX, loops, cues, local-file library, controller input, calibration, local-file recording and session saving all stay local.
- The header shows **Practice, not live** when offline. Listener counts, live badges and the public-station share chip are hidden. Go Live is disabled with the exact line **Connect to the internet to go on air**.
- **ON AIR is only shown for a real broadcast.** Cached public phase or team state no longer turns on the ON AIR badge, timer, document title or updater hold.
- **Back online:** Studio reconnects quietly, flushes queued station updates, refreshes channels, syncs sessions/settings and offers a “Go live” banner instead of starting the stream by itself.
- **Dropped connection during a live show:** the encoder keeps running locally and queues audio for the relay; Studio keeps the show state and timer, keeps decks playing, shows **Reconnecting… Your mix keeps playing on this computer**, and resumes the relay upload automatically when the relay/network returns. This is handled separately from offline practice, so a live show is never labelled “Practice, not live”.
- **Practice recording:** the DJ mixer REC button records the master bus and saves a `FREQ-practice-YYYY-MM-DD-HH-mm-ss.webm` file with a local Save dialog (browser desk falls back to a download). It needs no network and never uploads.

## Shared pieces for the Chromebook desk

The pure logic lives in `shared/sessionState.ts` and `shared/offlinePractice.ts`: per-item session model, named sessions, per-item merge/conflict line, offline labels and Go Live lock, reconnect plan, dropped-show plan and local recording naming. The desktop adapter is in `desktop/src/sessionStore.ts` and `desktop/src/practiceRecording.ts`. No website UI or native Android source was changed; the root/desktop/Android files changed outside `desktop/` and `shared/` are version metadata plus the new API route and SQL migration.

## Tests and build

- Shared tests: **201 pass** (`node --test shared/*.test.ts`, merged with main), including new `shared/sessionState.test.ts` (save/restore every item, named sessions, per-item timestamps, newest-wins conflicts, conflict line) and `shared/offlinePractice.test.ts` (practice labels, no counts/badges, Go Live lock line, ON AIR truth, reconnect offer, dropped-show resume, recording naming).
- Desktop tests: **159 pass** (`node --test desktop/tests/*.test.ts`), including new `desktop/tests/sessionPersistence.test.ts` (capture/restore round-trip for every item, prefs write/read, autosave interval + close flush, active-session autosave, account sync merge/conflict + failed upload + offline no-op, offline local recording save), `desktop/tests/studioSessionApi.test.ts` (per-account API storage, validation, schema) and four new `desktop/tests/streamPlan.test.ts` relay reconnect cases.
- Desktop TypeScript check: **pass** (`npx tsc --noEmit -p desktop/tsconfig.json`).
- Desktop build: **pass** (`npm --prefix desktop run build`, renderer + Electron main + preload). Root build: **pass** (`npm run build`).
- Release workflow builds Windows Setup + Portable exe and the Android APK from `main` with version 1.4.19 and versionCode 36.

## Still needs the real laptop / hardware

- No Windows laptop, controller or audio interface is attached to this Linux build machine. Actual audio playback, cue output, WASAPI phones jack, controller MIDI learn/calibration and stream reconnect against the real relay must be checked on the owner’s laptop.
- Refresh Studio once to get 1.4.19, then check the Sessions panel offline and online with a signed-in account; restore a session with no Wi-Fi and confirm decks, positions, cues, loops, mixer/FX, routing, MIDI calibration, crates, layout and lights come back.
- Record a short practice mix with Wi-Fi off and confirm the WebM file lands where the Save dialog points.
- Go live, pull the network for a few seconds, confirm Studio says Reconnecting and decks keep playing, then reconnect and confirm the relay resumes. Do not use a real show for this first check.
- The account sync endpoint ships in the repository API (`/api/studio-sessions`) and table auto-creation; if the production site API is not redeployed from `main`, sync stays local-first and retries until it is.

## Version

- Studio / package version: **1.4.19**
- Android versionName **1.4.19**, versionCode **36**
- Assets: FREQ Studio Setup exe, Portable exe, APK, latest.yml, blockmaps.
