# FREQ 1.4.17 — real Windows audio routing and Pioneer hardware gap audit

FREQ Studio 1.4.17 fixes the "controller PHONES jack does not work, it pushes to the laptop" routing bug as far as the Windows app audio engine allows, and audits the DDJ-RB and DDJ-1000 controls and LEDs. Website, phone app, relay, channel team server and the soft lights look are unchanged. Only the Studio desktop app (and its controller profiles) changed.

## How audio routing now works

- **Windows output devices, not just the system default:** the Studio main process lists active Windows playback endpoints from the Windows MMDevices registry (with a PnP fallback). The renderer lists Chromium `audiooutput` sinks with real names after the Electron media permission is granted. Settings → **Audio output** and the DJ mixer **Output** drawer show one picker for master and one for headphone/cue, plus Windows default and Automatic.
- **Automatic defaults:**
  - No controller sound card: master = Windows default, cue = Windows default.
  - Controller sound card found (DDJ-RB, DDJ-1000 and others): master = the controller's main output. If Windows shows a separate controller headphone/cue endpoint, cue = that endpoint. If not, cue = the last laptop/second output, never the controller's main pair.
  - Manual choices always win over automatic. Choices are saved on the computer.
- **Engine path:** decks and FX go through the master fader; microphones have their own bus. Master goes to the chosen output (`AudioContext.setSinkId`, with an `<audio>` element sink fallback) and also feeds recording, meters and master-to-cue. The cue bus is separate. The live stream captures the master/program bus directly, so PFL/cue can never enter the broadcast.
- **PFL and cue mix:** each deck's PFL button sends that pre-fader channel to the cue bus. Cue mix uses an equal-power blend (0 = cue only, 1 = master only). Cue level is separate. On-screen controls, Settings and the controller cue mix/level knobs share one saved state (the knobs were not reaching the engine before).
- **Split cue:** one switch makes the headphone output cue on the left and master on the right. Also available as a learnable controller input.
- **Microphone routing:** three switches — mic to master and recording, mic to stream, mic to cue. The mic keeps its own level from the mixer MIC fader, controller MIC knob or show-mic level. Cue never feeds the stream.
- **Latency and WASAPI:** latency mode (Low / Balanced / Stable), buffer size (256, 512, 1024, 2048 samples) and WASAPI mode selector. Default is Balanced · 512 samples · WASAPI shared for low-end laptops. The engine asks for this latency when Studio starts. **WASAPI exclusive is not available through the Chromium/Electron audio engine**; if selected, the app says so plainly and keeps shared mode.
- **Hot plug:** when a chosen output disappears (USB unplug, driver restart, failed sink switch), master and cue fall back to the last laptop output or Windows default with a plain message. Decks, recording and the live stream keep running. When the device comes back, the saved route is applied again automatically.

## Pioneer DDJ-RB and DDJ-1000 fixes this turn

- Added a dedicated `pioneer-ddj-1000` controller detection profile and output hints for both controllers' USB sound cards.
- Wired controller cue-mix and cue-level knobs to the audio engine.
- Added split cue (engine, screen switch, learn target).
- Added tempo range as a learnable controller input (cycles 6/8/10/16/50%) and learnable LED targets for tempo range, browse/load, Beat FX level (continuous, follows FX knob) and Beat FX select lamps.
- Added a `New mapping` button in MIDI Monitor & Learn so a new controller can be mapped from a blank sheet without code (learn controls and lights, save name, export/import JSON).
- Added a controller/audio status line to the DJ mixer and the routing panel.

## The honest limit on the controller PHONES jack

Both DDJ-RB and DDJ-1000 expose headphone audio as USB channels 3/4 of one sound card. Chromium can only select a stereo endpoint, not channels 3/4 of a 4-channel device. So FREQ can now send master to the controller's USB main output, and cue to a second Windows output (for example laptop headphones or a USB headphone adapter), but it **cannot yet drive the headphones plugged into the controller's own PHONES jack**. That needs a native 4-channel WASAPI/ASIO backend and a real controller to test. See `docs/HARDWARE-GAPS.md` for the full gap list and the hardware test checklist.

## Tests and build

- Desktop tests: **126 pass** (`node --test desktop/tests/*.test.ts`), including new tests for routing defaults (controller as master, controller phones/cue endpoint, laptop fallback), split cue, cue mix equal-power math, cue-never-in-stream invariant, hot-plug fallback and automatic restore, Windows output endpoint parsing, LED state mapping for new lamp targets, learnable split-cue/tempo-range inputs, and profile hints.
- Shared tests: **154 pass** (`node --test shared/*.test.ts`).
- Desktop TypeScript check: **pass** (`npx tsc --noEmit -p desktop/tsconfig.json`).
- Desktop build: **pass** (`npm --prefix desktop run build`, renderer + Electron main + preload).
- Web build check: included when shared files change (`npm run build`).
- Release artifacts (Setup exe, Portable exe, Android APK) are built by the `release-all.yml` GitHub workflow for tag `v1.4.17`. The APK updates over the previous 1.4.16 build (versionCode 33 → 34).

## What only your real laptop and controller can confirm

- Master audio from the DDJ-RB / DDJ-1000 RCA or main outputs.
- Whether Windows shows one or two DDJ playback endpoints, and whether the controller PHONES jack works (expected to need the native backend above).
- Cue only in headphones, split cue left/right, PFL buttons, cue mix/level knobs.
- Mic routing to stream/master/cue and no cue bleed into the live stream.
- Hot-plug unplug/replug during a live show.
- All LEDs and controls on both controllers, including the newly learnable tempo range, browse, FX level/select lamps and split cue.
- Audio latency, CPU and stability on a low-end laptop.
