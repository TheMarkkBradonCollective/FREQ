# FREQ Studio 1.4.18 — hardware gap audit (Pioneer DDJ-RB and DDJ-1000 + native PHONES jack)

This list covers the Windows Studio exe. **No real Windows PC, DDJ-RB or DDJ-1000 is attached to the Linux build machine.** The native WASAPI helper is compiled on the Windows GitHub runner and the packaged helper is run there (`--version` and `--list`) by `dist:win`, but **no real 4-channel playback, controller PHONES jack or master output has been heard or verified on hardware**. What is described below as working is proven by unit tests, type check, build and the helper protocol; the physical jacks, LEDs, knobs and MIDI notes still need a check on your laptop and controller.

## A. Audio routing gaps (the PHONES jack bug and related)

| # | Gap found | Fixed in 1.4.18? | What changed / what is left |
|---|---|---|---|
| A1 | Master always went to the default Windows output (`ctx.destination`). The controller sound card could not be picked. | **Yes** (1.4.17) | Real Windows output list and master picker. Master uses `AudioContext.setSinkId`, with an `<audio>` sink fallback. |
| A2 | Headphone/cue device was only in a hidden DJ drawer, not saved, not restored. | **Yes** (1.4.17) | Cue picker in Settings → Audio output and DJ mixer drawer; saved and restored. |
| A3 | Controller detected with its own sound card did not route master/cue to it. | **Yes** (1.4.17, extended 1.4.18) | Automatic stereo routing: controller sound card → master; separate controller headphone endpoint → cue; otherwise cue goes to a second output. 1.4.18 adds the native 4-channel path before this stereo path. |
| A4 | **Controller PHONES jack (DDJ-RB and DDJ-1000) is USB channels 3/4.** Chromium can only select a stereo endpoint per device, so 1.4.17 could not send cue to channels 3/4 of one 4-channel USB sound card. | **Yes, native path built — real phones-jack playback still needs hardware check** | New native helper `desktop/native/freq-wasapi.exe` (C++ / WASAPI, no Node native ABI). Electron main lists endpoints (`--list`) and starts the helper with device, mode, master pair `0,1`, cue pair `2,3`, buffer and the Web Audio engine rate. The engine taps master (after the master/stream/record split) and the post-level headphone bus into a 4-channel tap; 512-frame interleaved float frames `[masterL, masterR, cueL, cueR]` go over IPC → helper stdin → WASAPI render client → master channels 1/2, cue channels 3/4. Local stereo outputs are muted while native is active. Stream, recording and the browser/phone app stay on the normal stereo path. |
| A5 | PFL buttons set app state, but cue-mix and cue-level knobs only changed React state. | **Yes** (1.4.17) | Cue mix, cue level and split cue share one saved routing store used by PFL, knobs, DJ screen, Settings and engine. |
| A6 | Cue mix only worked after an explicit headphone device was chosen. | **Yes** (1.4.17) | Equal-power cue/master blend always follows the knob (0 = cue only, 1 = master only); default is cue only. Same cue bus feeds the native cue tap. |
| A7 | Split cue did not exist. | **Yes** (1.4.17) | Split cue (cue left, master right) in engine, Settings, DJ mixer and learnable `splitcue` input. Works on the cue channels in native mode. |
| A8 | Microphone had no stream/master/cue routing choice. | **Yes** (1.4.17) | Split mic buses with three switches; cue never feeds the stream. Cue bus including mic-to-cue reaches the native cue channels. |
| A9 | No latency, buffer or WASAPI controls. | **Yes on native path, limited on stereo path** | Latency mode, buffer (256/512/1024/2048, default 512) and WASAPI mode selector. The native controller path honours selected buffer and the Web Audio sample rate (48 kHz or 44.1 kHz), and tries **Exclusive** when selected, falling back to **Shared** with a plain note if the device refuses. The stereo Web Audio fallback always uses Windows shared mode. |
| A10 | Hot plug could leave sink selection broken. | **Yes** (1.4.17, extended 1.4.18) | Stereo path: fallback to last laptop/default output, restore on return. Native path: helper emits a device-invalidated error on unplug; Studio falls back to the stereo sinks at once, shows one plain line, and retries the helper on device change, manual Refresh, settings change or controller selection change. |
| A11 | Controller status line did not show sound-card/audio routing state. | **Yes** | DJ mixer and Settings/Audio output show controller, sound-card state, active master/cue route, native mode (`WASAPI shared/exclusive`), channels 1/2 and 3/4, buffer, fallback reason and engine latency. |
| A12 | Native backend availability and channel selection. | **New in 1.4.18** | Native is used only when **all** of these are true: a controller is detected, the helper binary is present, "Use controller PHONES jack" is on, both Master and Cue targets are Automatic, and the Windows endpoint reports at least 4 channels for the chosen mode. Otherwise the 1.4.17 stereo path runs unchanged and the panel shows one plain "Controller PHONES jack not available: …" line saying why. Manual master/cue picks always use the stereo path. |
| A13 | No way to confirm which output makes sound. | **New in 1.4.18** | Audio output panel has **Test master** (440 Hz) and **Test cue** (880 Hz) buttons. Tones are injected after the stream/recording split and last about 0.65 s. Test cue goes to the post-level headphone bus so it works even with Cue level low; the tone never enters the stream or a recording. |
| A14 | Separate master cue action was missing. | **New in 1.4.18** | "Master cue" switch in Audio output adds the master bus to headphones without moving the cue mix knob. Learnable controller action `mastercue` (spare button; no unverified default note guessed). Works on both stereo and native cue paths. |
| A15 | Controller calibration UI was missing. | **New in 1.4.18** | Per-profile calibration for **Jog wheel**, **Faders & pitch** and **Knobs & filters**: listen to a control, see live raw and mapped values, range check (min/max seen), capture low / centre / high, set deadzone 0–16 and invert, save per controller mapping profile, reset, and carry with Export/Import mapping. Values are clamped and applied inside the MIDI engine. |

### Honest WASAPI and channel detail

- **Shared mode:** the helper only opens shared output when the Windows mix format itself exposes **4 or more channels**. If Windows reports 2 channels, it refuses and Studio falls back to stereo with the plain reason; Windows is never allowed to fold channels 3/4 into stereo and pretend it worked.
- **Exclusive mode:** the helper asks WASAPI for 4-channel exclusive float output at the engine rate. If that is refused it tries shared only when the endpoint exposes 4 channels, and the panel says plainly that exclusive was refused and shared is active. If neither exposes 4 channels, Studio falls back to stereo.
- **DDJ-RB vs DDJ-1000:** both Pioneer units put main audio on USB channels 1/2 and PHONES on channels 3/4, and the helper reports the actual Windows channel count. The DDJ-RB normally needs the **Pioneer DDJ-RB driver** installed so Windows exposes the 4-channel USB audio path; without it Windows often shows only a 2-channel endpoint. The DDJ-1000 normally uses the **Pioneer DDJ-1000 driver**; some Windows/driver versions expose one 4-channel DDJ-1000 endpoint, while some show separate stereo playback endpoints (for example a separate DDJ-1000 headphones endpoint). If a separate headphone endpoint exists, the 1.4.17 stereo auto path can still send cue to it without native mode; the native path needs a single endpoint that reports 4+ channels. Do not assume the two models behave identically on your PC: check what Windows lists and what the panel reports.

## B. LEDs on DDJ-RB and DDJ-1000

"Built-in" means already in the map; it still needs a real-device check. "Learn" means a Light Learn target exists and follows app state, but the exact MIDI note is not guessed in the built-in map.

| LED | DDJ-RB | DDJ-1000 | Note |
|---|---|---|---|
| Play / pause, Cue | Built-in | Built-in | Real hardware check. |
| Sync, Master sync | Built-in | Built-in | Existing map. |
| Loop in / loop out / reloop / beat loop | Built-in | Built-in | Existing map. |
| Hot cue pads (stored / playing) | Built-in (on/off pads) | Built-in (colour pads) | Pad colours need real DDJ-1000. |
| Pad mode select | Built-in default notes | Built-in default notes | Learn target per mode. Check notes on hardware; learn if different. |
| Channel FX on/off | Built-in | Built-in | Existing map. |
| Beat FX on/off | Per-deck FX lamp built-in | Latched beat FX lamp built-in (94 46) | Existing map. |
| Beat FX select lamps (echo, delay, reverb, flanger, phaser, crush, filter) | Learn | Learn | Global Light Learn targets and state mapping; exact notes need hardware check. |
| Beat FX level LED ring | Learn | Learn | Continuous target follows `fxWet`; exact CC needs hardware check. |
| Channel LED meter | Built-in CC 0x02 per deck channel | Built-in CC 0x02 per deck channel | Needs hardware check. |
| Master LED meter | Learn (no built-in) | Built-in CC 0x02 on ch 7 | Existing + learn target. Needs hardware check. |
| Browse / load | Load + queued built-in; browse lamp Learn | Load + queued built-in; browse lamp Learn | Exact browse-lamp note needs hardware check. |
| Tempo range | Learn | Learn | Exact note needs hardware check. |
| Slip | Built-in | Built-in | Existing map. |
| Quantize | Built-in | Built-in | Existing map. |
| Jog ring / jog display | No jog screens on DDJ-RB | Jog display messages built-in | Needs real DDJ-1000 check. |

## C. Physical controls on DDJ-RB and DDJ-1000

| Control | Status in 1.4.18 | Note |
|---|---|---|
| Jog wheel scratch / seek and side jog bend | Built-in | Existing map. Scratch feel needs hardware check. Calibration (centre, deadzone, range, invert) can now be saved per profile. |
| Pitch faders and pitch bend buttons | Built-in + calibration | Pitch fader follows "Faders & pitch" calibration. |
| Tempo range button | **Learn only** (`temprange:<deck>`) | Added in 1.4.17; assign in MIDI Learn and test. |
| Channel faders, crossfader, EQ, trim/gain, filter | Built-in + calibration | Follow "Faders & pitch" / "Knobs & filters" calibration. |
| Hot cue / loop / beat jump pads | Built-in | Existing pad-mode map. |
| Sampler pads | Built-in pad input | Triggers app sampler. Needs hardware check. |
| Pad FX and Roller | Built-in pad modes | Hold/release handled. |
| FX controls: beat select, on/off, next/prev, FX knob | Built-in + knob calibration | Existing map; FX wet follows calibration. |
| FX select buttons 1–4 | Built-in on mixer/FX channels | Needs hardware check. |
| Browse rotary and load buttons | Built-in | Needs hardware check. |
| Mic controls (mic level CC) | Built-in + calibration | Feeds split mic buses and routing choices. |
| PFL buttons | Built-in, pre-fader cue send | Now feeds both stereo cue and native cue channels 3/4. |
| Cue mix and cue level knobs | Built-in CC inputs | Wired to engine; work on both stereo and native cue paths. |
| Split cue button | **Learn only** (`splitcue`) | Map a spare button or use the screen switch. DDJ-RB/1000 have no dedicated split button. |
| Master cue / listen-to-master button | **Learn only** (`mastercue`, new in 1.4.18) | Map a spare button or use the screen switch. No unverified default note guessed. |
| Controller calibration | **New in 1.4.18** | Controller Profile panel: listen, live values, range check, capture, deadzone, invert, save per profile. |

## D. Controller link, mapping and recovery

| Item | Status | Note |
|---|---|---|
| Disconnect / reconnect recovery (MIDI) | Existing | Port re-poll, stuck-note release, output port reopen. Needs real unplug test. |
| Disconnect / reconnect recovery (audio) | **Extended** | Stereo sinks: device-change event + 2.6 s poll, fallback message, automatic restore. Native helper: WASAPI `AUDCLNT_E_DEVICE_INVALIDATED` or helper exit triggers immediate stereo fallback with one plain line; helper retries on replug/refresh/settings/controller changes. |
| Device auto-detect | **Extended** | Controller sound card detected from MIDI, Windows render endpoints and helper device list. |
| Mapping editor / MIDI Learn | Existing + new targets | Learn any control, shift layers, 14-bit CC, relative encoders, save/rename/export/import; `New mapping`; `splitcue`, `temprange` and new `mastercue` rows. |
| Light Learn / saved controller profiles | Existing | Per-port saved maps in localStorage. Needs real LED check. |
| Controller calibration | **Present in 1.4.18** | Saved on the mapping profile (format version 3), exported/imported with the map, clamped (`low`/`high` 0–127, high at least 2 steps above low, centre between low and high, deadzone 0–16) and applied in the MIDI engine for mapped absolute controls and jog wheels. |

## E. What still needs your real controller and laptop

1. **DDJ-RB PHONES jack:** install the Pioneer DDJ-RB driver, plug in the controller, open FREQ Studio 1.4.18 → Settings → Audio output. Confirm the panel says `NATIVE · shared` or `NATIVE · exclusive` (not `STEREO FALLBACK`). If it says "Windows reports 2 channels…", install the Pioneer driver or try WASAPI Exclusive, press Refresh. Press **Test cue** with headphones in the controller PHONES jack and **Test master** with speakers on the controller main outputs. Confirm master is not in the headphones unless cue mix/master cue asks for it, and cue is not in the main outputs.
2. **DDJ-1000 PHONES jack:** repeat the same check with the Pioneer DDJ-1000 driver. Note whether Windows shows one 4-channel endpoint or separate stereo endpoints; report which route the panel picks. Test the controller main outputs separately from PHONES.
3. **Real cue controls on the native path:** PFL deck A/B, cue mix knob from cue to master, cue level knob, split cue left/right, mic-to-cue, and the new Master cue switch/spare mapped button. Confirm the stream and a recording contain none of cue and no test tone.
4. **WASAPI modes:** try Shared and Exclusive with the real driver. If Exclusive is refused, confirm the panel plainly says shared mode is active and sound continues. Report which mode your driver accepts for 4 channels.
5. **Fallback path:** turn off "Use controller PHONES jack", pick a manual output, and unplug the USB during playback. Confirm Studio keeps playing on the 1.4.17 stereo path (master on controller/laptop, cue on a second stereo output), shows one plain reason line, and restores/reopens native on replug or Refresh. Confirm the live stream never stops.
6. **Packaged helper:** confirm the installed Setup / Portable has `resources/native/freq-wasapi.exe` and that the panel does not say the helper is missing. (The Windows release job builds, packs and runs the helper from `win-unpacked`; that is machine proof, not a phones-jack listening test.)
7. **Calibration:** in Settings → Controller profile, check faders, crossfader, knobs and jog on the real DDJ across their full travel; see raw/mapped values and the min/max range check; capture low/centre/high if needed, save per profile, reload, and confirm it is kept and exported/imported.
8. **Low-end laptop:** use Balanced · 512 shared first; check CPU, dropouts and latency with the helper active; compare Stable if needed.
9. **Everything else:** microphone routing, hot-plug MIDI, controller LEDs, Master cue/splitcue/tempo-range learn, and the regular LED/control checklist on both controllers.
