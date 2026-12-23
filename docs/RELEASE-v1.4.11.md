# FREQ 1.4.11 — the whole show in a browser

FREQ 1.4.11 turns `/desk` into a complete show desk for a Chromebook or low-end laptop. No desktop app and no server of your own are needed to import music, mix, go live or let a co-host take over.

The black and faded-green look, desktop Studio, Android listener, channels, existing controller/MIDI behaviour and the 1.4.10 co-host API stay.

## Browser desk (slices 1–4 on `/desk`)

- **Local music library** in IndexedDB: import a folder, files, or drag and drop. Stores audio, folder path, file name, size, duration, tags, artwork and date added. Search, sort, count and total size. Remove a track or clear the library.
- **Fast analysis in a Web Worker**: BPM, first beat, key, waveform peaks and loudness. Queue runs smallest first with an "Analysing N of M" line, results cached by file hash so re-import is instant.
- **Deck loading**: library tracks load into Deck A or B with stored peaks, beat grid and analysed BPM; Sync and tempo use them.
- **Web MIDI**: Chrome Web MIDI with remembered permission, plug/unplug reconnect, shared desktop profiles, lights where mapped, and MIDI Learn with save/export/import.
- **Go Live from the browser**: signed-in host picks a channel (`handle`, `handle_2`, `handle_3`). The desk captures its own Web Audio mix, encodes MP3 in a worker and sends chunks to the same FREQ relay the desktop Studio uses. `/api/stations` carries the channel, title, artwork and listener count. Status line: Off air, Connecting…, Live for N listeners, Stopped. Off-air/unsupported browsers get one plain line; no dead button.
- **Browser co-host bridge**: while `/desk` is open and signed in, it publishes the desk snapshot to `/api/station-cohosts/runtime` and applies queued co-host commands (load track from the desk library, play, pause, cue, tempo, FX, faders, crossfader, Go Live / Off Air). The browser console gains a **Tempo** slider per deck (`deck.tempo`). Owner invites, roles (Co-host / Producer), expiry, single use and revoke are available on `/desk` in **Co-hosts & invite links** as well as on the station page. Existing hashed invite rules stay: 24 h default, single use, revocable.
- **Docs**: [`docs/BROWSER-DESK.md`](BROWSER-DESK.md) and updated [`docs/CLOUDFLARE.md`](CLOUDFLARE.md).

## Version

Platform version **1.4.11** everywhere: web app `package.json`, `desktop/package.json` + lock, Android `versionName 1.4.11`, `versionCode 28`. Release artifacts: Setup and Portable exe, Android APK, tag `v1.4.11`.

## Checks done

- Tests: `node --test shared/*.test.ts desktop/tests/*.test.ts` — **194 tests, 194 passed, 0 failed**. New tests cover the browser Go Live state machine and publish payloads, browser co-host invite/claim/revoke and role rights, command application, and the 1.4.11 version bump.
- Web production build (`npm run build`): passed, including the MP3 encoder worker bundle (`deskMp3.worker` ~170 kB) and the analysis worker.
- Browser smoke test on the built `/desk` with a mocked FREQ API in Chrome (not a real account): imported generated WAVs, loaded Deck A, pressed Go Live → status **Live for 3 listeners**, relay ingest start/chunk/end called (8 MP3 chunks, ~71 KB in 1.6 s), `/api/stations` posted live with channel, listen URL and track, track update posted, stop posted off air with track cleared. Co-host runtime: snapshot published ~every 1.2 s, queued `deck.load` + `deck.play` + `deck.tempo` all applied and acked, Deck B playing with −2.5% tempo. Console in the browser: invite claim, live state, both Tempo sliders, changing tempo sent `deck.tempo` with percent 4. Signed-out and no-AudioContext pages show one plain line and no dead Go Live button. Layout at 1440, 820 and 390 px: no horizontal overflow, controls inside the panel.
- Desktop TypeScript (`npx tsc --noEmit`): our changed/new web files are clean; pre-existing errors in `functions/api/cohost.ts` and desktop/Electron files are unchanged.
- Release workflow `release-all.yml` triggered for `v1.4.11` (Android `versionCode 28`), publishing Setup, Portable, APK and tag `v1.4.11`.
- Production deploy on the FREQ Cloudflare Worker `https://freq.themarkkbrandoncollective.workers.dev` (Workers Builds from `main`). Live check: `/desk` loads, manifest and service worker respond, `/api/health` is ok.

## What still needs a manual run

- Real audio through the relay from a real signed-in account on a Chromebook: go live, check listeners on the station page, stop and confirm the station goes off air.
- A real second FREQ account claiming an invite link in a second browser or phone against the browser desk.
- Real Chrome folder picker and real MP3/M4A/FLAC files from the library (automated checks used generated WAV files and a simulated folder change).
- Real MIDI controller hardware and real broadcast quality on a real network.
