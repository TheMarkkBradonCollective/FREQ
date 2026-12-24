# FREQ Studio 1.4.17 — hardware gap audit (Pioneer DDJ-RB and DDJ-1000 + audio routing)

This list covers the Windows Studio exe. **No real Windows PC, DDJ-RB or DDJ-1000 is attached to the build machine.** Everything marked "fixed" below is covered by unit tests, type check and build. Real output jacks, LEDs, knobs and MIDI note numbers still need a check on your laptop and controller.

## A. Audio routing gaps (the PHONES jack bug and related)

| # | Gap found | Fixed in 1.4.17? | What changed / what is left |
|---|---|---|---|
| A1 | Master always went to the default Windows output (`ctx.destination`). The controller sound card could not be picked. | **Yes** | Added a real Windows output list and a master output picker. Master uses `AudioContext.setSinkId`, with an `<audio>` sink fallback. |
| A2 | Headphone/cue device was only in a hidden DJ drawer, not saved, and not restored after reload. | **Yes** | Cue output picker is in Settings → Audio output and the DJ mixer drawer. It is saved and re-applied at start. |
| A3 | Controller detected with its own sound card did not route master/cue to it. | **Yes** | Automatic routing: controller sound card → master main output; separate controller headphone endpoint → cue; otherwise cue goes to a second output (laptop headphone/speakers). Dedicated DDJ-1000 profile added; DDJ-RB profile extended with render-output hints; Windows render endpoints now come from the MMDevices registry (`audioOutputs`). |
| A4 | **Controller's own PHONES jack (DDJ-RB and DDJ-1000) is USB audio channels 3/4.** Chromium sets a stereo sink per endpoint, so it cannot send to channels 3/4 of one 4-channel USB device. This is why the controller PHONES jack stayed silent while audio went to the laptop. | **Partly — native limit** | Master now goes to the controller USB output when Windows lists it. If Windows shows only one stereo DDJ endpoint, cue goes to the laptop/second output and the app says this in plain words. Driving the controller's PHONES jack directly needs a native 4-channel WASAPI/ASIO backend; that is **not** in 1.4.17. Needs real controller + driver to build and test. |
| A5 | PFL buttons set app state, but controller cue-mix and cue-level knobs only changed React state; they did not reach the audio engine. On-screen sliders were uncontrolled and not saved. | **Yes** | Cue mix, cue level and split cue now live in one saved routing store. Deck PFL buttons, controller knobs, DJ screen, Settings and audio engine all use it. |
| A6 | Cue mix (cue vs master) only worked after an explicit headphone device was chosen; the engine default (0) and desk default (0.5) disagreed. | **Yes** | Equal-power cue/master blend now always follows the knob (0 = cue only, 1 = master only). Default is cue only so one output never doubles master. |
| A7 | Split cue (cue left, master right) did not exist. | **Yes** | Added split-cue switch in Settings and DJ mixer, real left/right split in the engine, and a learnable `splitcue` controller input. |
| A8 | Microphone only went into master/stream. No choice for stream, master or cue; no independent cue send. | **Yes** | Mic buses split. Separate switches: mic to master/recording, mic to stream, mic to cue. Mic keeps its own level (mixer MIC fader / controller MIC knob / show mic gain). Cue bus is never connected to the stream bus. |
| A9 | No latency, buffer or WASAPI controls. | **Partly** | Added latency mode, buffer size (256/512/1024/2048, default 512) and WASAPI shared/exclusive selector. Engine uses the latency hint at start; a 512-sample balanced shared-mode default suits a low-end laptop. **WASAPI exclusive is not implemented** in Chromium Web Audio; choosing it shows a plain notice and keeps shared mode. |
| A10 | Hot plug: unplugging the controller could leave sink selection broken; no fallback or restore. | **Yes** | On device removal or failed sink switch, master/cue fall back to the last laptop output (or Windows default) with a plain message. Stream and decks keep running. When the device returns the saved route is applied again without restarting the show. |
| A11 | Controller status line did not show sound-card/audio routing state. | **Yes** | DJ mixer shows an audio/controller status line; Settings/Audio output shows controller model, sound-card state, active master/cue outputs, fallback notices and measured engine latency. |

## B. LEDs on DDJ-RB and DDJ-1000

"Built-in" means already in the 1.4.17 map; it still needs a real-device check this release. "Learn" means a Light Learn target exists and follows app state, but the exact MIDI note is not guessed in the built-in map.

| LED | DDJ-RB | DDJ-1000 | Fixed this turn? / note |
|---|---|---|---|
| Play / pause, Cue | Built-in | Built-in | Existing map. Real hardware check. |
| Sync, Master sync | Built-in | Built-in | Existing map. |
| Loop in / loop out / reloop / beat loop | Built-in | Built-in | Existing map. |
| Hot cue pads (stored / playing) | Built-in (on/off pads) | Built-in (colour pads) | Existing map. Pad colours need real DDJ-1000. |
| Pad mode select | Built-in default notes | Built-in default notes | Learn target per mode. Check notes on hardware; learn if different. |
| Channel FX on/off | Built-in | Built-in | Existing map. |
| Beat FX on/off | Per-deck FX lamp built-in | Latched beat FX lamp built-in (94 46) | Existing map. |
| Beat FX select lamps (echo, delay, reverb, flanger, phaser, crush, filter) | Learn | Learn | **Added** global Light Learn targets and state mapping. Exact notes need hardware check. |
| Beat FX level LED ring | Learn | Learn | **Added** continuous FX-level Light Learn target that follows the FX knob (`fxWet`). Exact CC needs hardware check. |
| Channel LED meter | Built-in CC 0x02 per deck channel | Built-in CC 0x02 per deck channel | Existing map. Needs hardware check. |
| Master LED meter | Learn (no built-in) | Built-in CC 0x02 on ch 7 | Existing + learn target. Needs hardware check. |
| Browse / load | Load + queued built-in; browse lamp Learn | Load + queued built-in; browse lamp Learn | **Added** browse/load lamp Light Learn target. Exact browse-lamp note needs hardware check. |
| Tempo range | Learn | Learn | **Added** tempo-range lamp Light Learn target + state mapping. Exact note needs hardware check. |
| Slip | Built-in | Built-in | Existing map. |
| Quantize | Built-in | Built-in | Existing map. |
| Jog ring / jog display | No jog screens on DDJ-RB | Jog display messages built-in | Existing map. Needs real DDJ-1000 check. |

## C. Physical controls on DDJ-RB and DDJ-1000

| Control | Status in 1.4.17 | Fixed this turn? / note |
|---|---|---|
| Jog wheel scratch / seek and side jog bend | Built-in | Existing map. Scratch feel needs hardware check. |
| Pitch faders and pitch bend buttons | Built-in | Existing map. |
| Tempo range button | **Learn only** (`temprange:<deck>` action cycles 6/8/10/16/50%) | **Added** input action and MIDI Learn row. No verified built-in note was guessed; assign it in MIDI Learn and test. |
| Channel faders, crossfader, EQ, trim/gain, filter | Built-in | Existing map. |
| Hot cue / loop / beat jump pads | Built-in | Existing pad-mode map. |
| Sampler pads | Built-in pad input, triggers app sampler | Existing map. Needs hardware check. |
| Pad FX and Roller | Built-in pad modes, hold/release handled | Existing map. |
| FX controls: beat select, on/off, next/prev, FX knob | Built-in | Existing map. |
| FX select buttons 1–4 | Built-in on mixer/FX channels | Existing map. Needs hardware check. |
| Browse rotary and load buttons | Built-in (relative browse CC + load notes) | Existing map. Needs hardware check. |
| Mic controls (mic level CC) | Built-in | Existing; now feeds the split mic buses and routing choices. |
| PFL buttons | Built-in, pre-fader cue send | Existing; now synced with shared cue routing. |
| Cue mix and cue level knobs | Built-in CC inputs | **Wired to the engine this turn** (before, the knobs only changed UI state). |
| Split cue button | **Learn only** (`splitcue` action) | **Added** input action. DDJ-RB/1000 have no dedicated split button; map any spare button or use the screen switch. |
| Master cue / listen-to-master button | Not a separate verified control | Use the cue mix knob toward master, or learn a spare button to a future master-cue action. Not added this turn. |

## D. Controller link, mapping and recovery

| Item | Status | Note |
|---|---|---|
| Disconnect / reconnect recovery (MIDI) | Existing | Port re-poll, stuck-note release, output port reopen. Needs real unplug test. |
| Disconnect / reconnect recovery (audio) | **Fixed** | Device-change event + 2.6 s poll; fallback message and automatic restore. |
| Device auto-detect | **Extended** | Dedicated `pioneer-ddj-1000.json`; DDJ-RB hints updated; controller sound card detected from Windows render endpoints as well as MIDI/input devices. |
| Controller status line | **Fixed** | DJ mixer status line; routing panel shows controller, sound card and active outputs. |
| Mapping editor / MIDI Learn | Existing + **New mapping** | Existing learn for any control, shift layer, 14-bit CC, relative encoders, save/rename/export/import. **Added** `New mapping` button that starts a blank map for the current controller without code, plus split-cue and tempo-range rows. |
| Light Learn / saved controller profiles | Existing + **extended targets** | Per-port saved maps in localStorage; added tempo range, browse, FX level and FX select lamp targets. |
| Calibration UI (jog sensitivity / aftertouch / knob scaling) | **Not present** | No calibration feature existed before this turn and none was added. Treat as an open gap; needs a design and real hardware. |

## E. What still needs your real controller and laptop

1. **DDJ-RB / DDJ-1000 PHONES jack:** plug headphones into the controller, check Windows Playback devices, and confirm whether one or two DDJ endpoints appear. If one 4-channel endpoint appears, the controller PHONES jack cannot be driven by this build (A4). Workaround: use a second Windows output for cue.
2. **Master routing:** pick the DDJ USB output as Master in Settings → Audio output and confirm sound comes from the controller RCA/master jacks.
3. **Cue routing:** PFL a deck with fader down, turn cue mix/level, confirm cue is only in headphones and **not** in the stream. Test split cue left/right.
4. **Mic routing:** toggle mic to stream/master/cue and confirm cue never enters the stream.
5. **Hot plug:** unplug the controller during a live show; confirm fallback message, continuous stream, then replug and automatic restore.
6. **Controller LEDs/controls:** check play/cue, sync, loop, pads, tempo range, browse, FX on/off/level, channel and master meters, cue mix/level knobs on both models. Learn any missing note in MIDI Learn / Light Learn and export the map.
7. **Low-end laptop:** compare Balanced · 512 shared mode with Stable and Low latency, and report CPU/audio dropouts.
