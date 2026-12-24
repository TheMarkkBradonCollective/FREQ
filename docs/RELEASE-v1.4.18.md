# FREQ 1.4.18 — native controller PHONES jack, test tones, master cue and controller calibration

FREQ Studio 1.4.18 adds a real native multi-channel WASAPI backend so cue audio can reach the controller's own PHONES jack on a DDJ-RB and DDJ-1000, while master goes to the controller main outputs. It keeps the 1.4.17 stereo path as a clean fallback, adds master/cue test tones, a learnable master cue action and a per-profile controller calibration UI. Website, phone app, relay, channel team server and the soft lights look are unchanged.

## How the phones jack now gets cue

- **Native helper process:** a small C++ helper (`desktop/native/freq-wasapi.cpp` → `freq-wasapi.exe`) is compiled with MSVC on the Windows build (`scripts/build-native-win.mjs`) and packed into both Setup and Portable via `extraResources` (`native/bin` → `resources/native`). It is a separate process, so there is no Node native-module ABI or electron-rebuild step.
- **Real WASAPI render client:** the helper is spawned by the Electron main process (`desktop/electron/nativeAudio.ts`). `--list` enumerates active Windows render endpoints with channel counts; playback uses `IAudioClient` + `IAudioRenderClient` in **shared** or **exclusive** mode. It opens the controller sound card, writes master to output channels **1/2** and cue to **3/4**, and reports the mode it really opened.
- **Audio tap in Studio:** when native output is active, the Web Audio engine taps master (after the stream/recording split, including master fader and master test tone) and the post-level headphone bus (PFL/cue, cue mix, split cue, master cue, cue test tone) into a 4-channel AudioWorklet/ScriptProcessor. It posts 512-frame interleaved float chunks `[master L, master R, cue L, cue R]` over IPC; the main process writes them to the helper's stdin. The helper runs at the Web Audio engine's real sample rate (48 kHz or 44.1 kHz), so 44.1 kHz laptops stay in tune.
- **Local stereo output is muted only while native works:** the existing stereo sinks are disconnected from local playback but remain available for instant fallback. The broadcast stream, recording, meters, browser build and phone app are untouched and stay on the normal stereo mix.
- **When native is chosen:** controller detected, helper present, "Use controller PHONES jack" on, both Master and Cue output targets set to Automatic, and the Windows endpoint reports at least 4 channels for the chosen mode. Any manual output pick uses the stereo path.
- **Shared vs exclusive, plainly:** Shared mode is only accepted when the Windows mix format itself exposes 4+ channels; a 2-channel endpoint is refused rather than letting Windows fold channels 3/4 away. Exclusive mode asks for 4-channel exclusive output; if refused, it falls back to shared only when the endpoint has 4 channels, and the Audio output panel says so in plain words. The panel shows `NATIVE · shared` or `NATIVE · exclusive`, the device name, channels 1/2 and 3/4, and the buffer size.

## Clean fallback to the 1.4.17 stereo path

If the helper is missing, cannot start, the controller driver does not expose 4 channels, the show is running in a browser, or the native session fails mid-show (helper exit or USB unplug), Studio falls back to exactly the 1.4.17 routing: stereo master to the controller/main output and cue to the second output. One plain line in the Audio output panel says why the phones jack is not available (for example the helper is missing, Windows reports 2 channels, the driver is needed, or WASAPI exclusive was refused). The live stream keeps running. On replug, Refresh, or a settings/controller change, Studio retries the native helper automatically.

## Test tones

Audio output panel now has **Test master** (440 Hz) and **Test cue** (880 Hz) buttons. Each plays a short ~0.65 s tone only on that output: master tone after the broadcast/recording split, cue tone on the headphone bus. Neither tone enters the stream or a recording, and the cue tone stays audible even when Cue level is low.

## Master cue and controller calibration

- **Master cue:** new switch in Audio output adds the master bus to headphones without moving the cue mix knob. It is also a separate learnable controller action, `mastercue` (no unverified default note is guessed; map any spare button in MIDI Learn).
- **Controller calibration (saved per profile):** in Settings → Controller profile, choose **Jog wheel**, **Faders & pitch** or **Knobs & filters**, press **Listen to control**, and move the control. The panel shows live raw and mapped values, a range check (min/max/span seen), capture buttons for low/centre/high, sliders for low/high/centre/deadzone (0–16), invert, Save calibration and Reset. Values are clamped (low/high 0–127, high at least 2 raw steps above low, centre between low and high, deadzone 0–16), stored on the controller's mapping profile (mapping format version 3), exported/imported with the mapping, and applied inside the MIDI engine to mapped faders, crossfader, pitch, EQ, trims/filter, mic, cue knobs and jog wheels. Master cue and split cue remain separate learnable actions.

## Honest hardware limits (DDJ-RB vs DDJ-1000)

Both DDJ-RB and DDJ-1000 use USB channels 1/2 for main audio and 3/4 for PHONES, but the Windows drivers differ and nothing was tested on a real controller here. The DDJ-RB normally needs the Pioneer DDJ-RB driver installed for Windows to expose 4 channels; without it Windows often lists a 2-channel endpoint and Studio falls back to stereo. The DDJ-1000 normally uses the Pioneer DDJ-1000 driver; some Windows setups show one 4-channel endpoint, some show separate stereo endpoints. If separate stereo endpoints exist, the 1.4.17 stereo auto route can still send cue to a controller headphone endpoint without native mode; native mode needs one 4+ channel endpoint. See `docs/HARDWARE-GAPS.md` for the full audit and the exact laptop/controller test list.

## Tests and build

- Shared tests: **168 pass** (`node --test shared/*.test.ts`), including release version 1.4.18 checks and the website/Chromebook shared tests merged from main.
- Desktop tests: **145 pass** (`node --test desktop/tests/*.test.ts`), including new tests for device channel mapping (4ch, 2ch, 6ch, shared vs exclusive), DDJ-RB/DDJ-1000 channel-shortage guidance, native and fallback route resolution, helper JSON list/ready/error protocol, calibration value clamping/maths and per-profile save/export/import, MIDI engine calibration, learnable `mastercue`, and electron-builder/helper packaging config.
- Desktop TypeScript check: **pass** (`npx tsc --noEmit -p desktop/tsconfig.json`).
- Desktop build: **pass** (`npm --prefix desktop run build`, renderer + Electron main + preload); root `npm run build` also run.
- Windows release job (`dist:win`) compiles `freq-wasapi.exe`, packs it into Setup and Portable, runs `scripts/verify-native-win.mjs` (checks helper in `win-unpacked/resources/native`, runs `--version` and `--list`, checks Setup/Portable exist and `app.asar` references the helper + IPC), and publishes v1.4.18 artifacts. APK versionName 1.4.18, versionCode 35.
- **Not tested here:** no real Windows PC, DDJ-RB or DDJ-1000 is connected to the Linux build machine. Actual phones-jack playback, main output routing, PFL/cue mix/cue level/split cue/master cue on hardware, driver channel counts, exclusive-mode acceptance, calibration feel and low-end laptop CPU use must be confirmed on the owner's laptop and controller using the checklist in `docs/HARDWARE-GAPS.md`.
