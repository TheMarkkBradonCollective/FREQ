# FREQ Studio 1.4.6 — speed and lightness pass

FREQ Studio 1.4.6 makes track analysis feel instant and cuts work for low-end Windows laptops and PCs (4 GB RAM, dual core, integrated graphics). The full 1.4.5 controller layer, Live and DJ one-screen layouts, full screen, Go Live, streaming and auto-update are unchanged.

## Track analysis

- **Shows at once:** loading a track immediately creates the deck and a rough 180-bar waveform from the raw file bytes (real PCM samples for WAV, fast byte-energy silhouette for MP3 and other compressed files), then the full analysis replaces it. Title, art, transport and playback are never blocked by analysis.
- **Background workers sized to the CPU:** analysis math runs in a pool of Web Workers (1 to 4, sized from the CPU core count); low-end / Lite mode uses one worker. The track being loaded jumps to the front of the decode queue, then the rest of the music folder runs as a background queue. The queue pauses while Go Live is streaming so the encoder keeps the CPU.
- **Low-rate decode:** analysis decodes at 11025 Hz mono instead of full 44.1/48 kHz stereo, so the decoder produces roughly 8x less audio to process and hold.
- **One-pass fast math:** one sample pass builds the finest waveform level and the 86 Hz tempo envelope together; tempo autocorrelation runs on that envelope, and key detection uses 4 windows x 5 octaves of Goertzel chroma. BPM, key, downbeat and waveform stay intact (bench sanity: BPM 123 and 8A / Am both before and after).
- **Disk cache next to the songs:** every folder-track result is saved as gzip JSON in `<music folder>\.freq\analysis\<sha1(relPath|size|mtimeMs)>.json.gz`. A changed file (size or modified time) gets a new key and misses the old cache. The second load reads the cache without decoding or math; both decks and the queue share the same in-flight job, and loaded decks rebuild the zoom pyramid from the cache.
- **Less RAM:** library tracks no longer keep the multi-resolution waveform pyramid; only the loaded deck keeps it. The compact peaks/low/mid/high waves stay on library tracks.

### Measured on a 300-track library

Bench script: `desktop/scripts/bench-146.ts`, 300 synthetic 90-second 124 BPM dance tracks, Node 24 on this 4-core Linux box. Two runs gave 4.6x both; second run numbers:

| Measurement | Before (1.4.5 analyzer, 44.1 kHz stereo) | After (1.4.6 analyzer, 11025 Hz mono) |
| --- | --- | --- |
| Math per track (average) | 196.69 ms | 42.72 ms (**4.6x faster**) |
| Math per track (p95) | 225.58 ms | 53.32 ms |
| 300 tracks total math | 59.0 s | 12.8 s |
| Second load (disk cache, average) | full analysis + decode again | 3.16 ms (62x less than the 1.4.5 math alone; no decode) |
| Cache file per 90 s track | — | 92.5 KB gzip (write 5.94 ms) |
| Time until deck has a waveform | waits for full decode + math | 0.059 ms compressed-file preview; 20.4 ms for a 60 s WAV |

- Cache check: 300 of 300 records restored, and a +1 ms modified-time change missed the cache as expected.
- The 1.4.5 numbers are the analysis math only; 1.4.5 also decoded the full-rate stereo file on the main thread before that, so the real 1.4.5 wait before a playable waveform was longer than the table shows.
- Library memory for 300 three-minute tracks (Node heap + ArrayBuffer measurement): the old per-track zoom pyramids took **484.4 MB** (1,653 KB per track); the new compact waves take **8.4 MB** (29 KB per track). Saving: about **484 MB** of RAM on a 300-track library.

## Speed and lightness pass

- **Lite / Battery saver mode:** new **Settings → Speed and battery** picker with **Auto**, **Lite / Battery saver**, and **Full**. Auto turns Lite on for 2-core machines and PCs with about 4 GB RAM (main process reports cores and total RAM at launch). Lite uses 30 fps waveforms, 1x canvas resolution, no blur/glow/shadows, animations off, 55 ms deck clock, 600 ms idle meter poll, one analysis worker, and one background queue slot.
- **GPU and animation cost:** removed every `backdrop-filter` glass blur, large panel/dock/deck shadows, glow/orb animations and duplicate legacy `.woff` fonts; canvas backing scale is capped (1.75x full, 1x Lite); waveform, deck clock and LED meters are frame-capped; the deck disc stops repainting when idle and does not spin in Lite mode.
- **Idle/background CPU:** the 20 ms deck loop timer now runs only while a loop is set (50 ms watchdog); the ScriptProcessor PCM tap for linked team desks is created only while a desk is actually linked; syncShow IPC is sent only when show data changes (was every second); team/host polling slowed from 700 ms to 1.2–1.5 s; folder library writes are debounced 2.5 s.
- **Startup:** window stays hidden until `ready-to-show`; saved-folder reconnect and library restore wait for browser idle (`requestIdleCallback`, 600 ms cap) so the first screen paints first; analyzer code is not in the main app bundle (worker/dynamic chunk only).
- **Installed size:** `afterPack` removes Chromium's 11.7 MB license page, Electron's demo `default_app.asar`, non-English locale packs and unused ffmpeg copies.

### Size and bundle numbers

Measured by packing `win-unpacked` with electron-builder 25.1.8 (Electron 35.7.5) before and after on this box:

| Item | 1.4.5 | 1.4.6 | Change |
| --- | --- | --- | --- |
| Installed folder (`win-unpacked`) | 261,789,595 B (261.8 MB) | 249,342,068 B (249.3 MB) | **-12,447,527 B (-12.4 MB, -4.8 %)** |
| `resources\app.asar` | 2,709,985 B | 2,541,792 B | -168,193 B (-6.2 %) |
| Setup installer | 80,901,469 B (80.9 MB) | 80,390,124 B (80.4 MB) | **-511,345 B (-0.5 MB, -0.6 %)** |
| Portable exe | 80,673,664 B (80.7 MB) | 80,162,318 B (80.2 MB) | **-511,346 B (-0.5 MB, -0.6 %)** |
| Android APK | 14,867,762 B (14.9 MB) | 14,868,330 B (14.9 MB) | +568 B (version bump only) |

- Release `v1.4.6` is published on GitHub with Setup, Portable, blockmap, `latest.yml` and the Android APK; the auto-update feed lists `version: 1.4.6`.
- Setup SHA-512 verified against `latest.yml`: `DpycVOrtOGxLBIK5eIsJa2FQ5rEuXraizKqPC9/b8Vfqo5RhCe7V1QKCZuEhRWb73E+FYJcLyTCo/Ya7DeoWlA==`.
- Portable SHA-512: `vQ4tHrU2BYOKGMXOX2w+TilWcnjBNqYijQWdQ7sPrp2ffO2ySnimi4h8gZ1C1PJmNOMZuaHn5H22sxsftnuUjg==`.
- The installer shrinks less than the installed folder because Chromium's 11.7 MB licence page compresses to about 0.5 MB inside Setup and Portable.

### Windows runtime numbers

The Linux build box has no Electron display/audio libraries, so it cannot run the Windows GUI for real startup, idle/playing RAM and playback CPU numbers. Those numbers need a check on the owner's Windows PC; the measured numbers above are analysis time, cache time, library RAM, installed size and app bundle size. What to check on Windows is listed below.

## Checks done here

- `npx tsc --noEmit -p desktop/tsconfig.json` passed.
- `node --test desktop/tests/*.test.ts` passed: 91 tests, 91 pass (includes new cache roundtrip, cache key/mtime, quick waveform and fast analysis tests).
- `npm --prefix desktop run build` and `npm run build` passed.
- `node desktop/scripts/bench-146.ts` passed on 300 tracks.
- electron-builder `--win --x64 --dir` passed on Linux and afterPack removed 11.71 MB; 1.4.5 baseline packed the same way for the installed-size comparison.
- Live Electron visual check could not run in this Linux box. UI changes (Speed and battery dock, quick waveform, Lite CSS) were checked by typecheck, build and code review only.

## Needs a check on the owner's Windows PC

- Install 1.4.6 over 1.4.5: auto-update prompt appears and installs.
- Load a song from the folder: title, art and quick waveform appear at once; BPM, key and full waveform fill in quickly in the background; playback starts without waiting.
- Load the same song again (and on the other deck): analysis is instant; check `<music folder>\.freq\analysis` exists and fills with `.json.gz` files.
- Load a folder with 100+ songs: UI stays smooth while the queue finishes; loaded song goes first.
- Switch Settings → Speed and battery between Auto, Lite and Full: Lite mode turns off blur/glow/spin and caps waveforms at 30 fps.
- Go Live streaming, controllers (1.4.5 layer unchanged), Live and DJ one-screen layouts, full screen, and audio playback on real speakers.
- Check Windows Task Manager numbers for startup time, idle RAM, playing RAM and CPU in Full vs Lite mode on the low-end PC.
