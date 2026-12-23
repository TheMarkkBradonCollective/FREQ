# FREQ Studio 1.4.5

FREQ Studio 1.4.5 adds the full controller layer: 54 built-in controller profiles across 13 brands, automatic plug-and-play detection with remembered ports, a full MIDI Learn screen with saved/renamed/exported/imported mappings and output Light Learn, seven pad modes shared by hardware pads and on-screen pads, shift layers, 14-bit CC handling, relative encoders, and full LED feedback including pad modes, loaded/queued lamps, channel FX, channel meters and master meters. The 1.4.4 background controller work, Go Live, streaming, auto-update and the Live and DJ layouts are unchanged.

## Controller profiles

Built-in profiles cover 54 controllers:

- **Pioneer / AlphaTheta DDJ and XDJ (21 profiles):** DDJ-RB, DDJ-400, DDJ-200, DDJ-SB / SB2 / SB3, DDJ-WEGO / WEGO2-4, DDJ-FLX2, DDJ-FLX4, DDJ-FLX6 / FLX6-GT, DDJ-FLX10, DDJ-REV1, DDJ-REV5, DDJ-REV7, DDJ-800, DDJ-1000 / 1000SRT, DDJ-SX / SX2 / SX3, DDJ-SZ / SZ2, DDJ-RZ / RX / RX2, DDJ-RX3, DDJ-XZ, XDJ-RR / RX2 / RX3, XDJ-XZ / AZ.
- **Denon DJ (8):** MC4000, MC6000 MK2, MC7000, MCX8000, Prime 2, Prime 4 / Prime 4+, Prime Go, SC5000 / SC6000 / SC Live.
- **Numark (5):** Mixtrack Pro 3 / Platinum FX / Pro FX, Party Mix / Party Mix II, NS6II / NS6, NV / NVII, NS7III / NS7II.
- **Hercules (3):** DJControl Inpulse 200 / 300 / 500, DJControl Starlight / Mix, DJConsole RMX / 4-Mx.
- **Native Instruments / Traktor (4):** Kontrol S2 / S3 / S4 / S5 / S8, Kontrol Z1 / Z2, Kontrol X1 / X1 MK2, Kontrol F1 / D2.
- **Reloop (3):** Beatpad 2 / Beatmix / Neon, Mixon 4 / Mixon 8, Ready / Ready 4.
- **Roland (2):** DJ-505 / DJ-202, DJ-808 / DJ-707M.
- **Allen & Heath (2):** Xone:96 / K2 / PX5, XONE:K1 / K2.
- **Vestax (2):** VCI-100 / VCI-300 / VCI-380, VCM-100 / Typhoon / Spin.
- **Rane (1):** One / Seventy / Seventy-Two / Four.
- **Gemini (1):** G2V / GMX / CDJ.
- **Akai (1):** Akai Professional / AFX / AMX.
- **Stanton (1):** Stanton DJ / SC / SCS.

Nine profiles marked **VERIFIED MAP** use sourced Pioneer DDJ message tables: DDJ-RB, DDJ-400, DDJ-SB3, DDJ-FLX4, DDJ-FLX6, DDJ-800, DDJ-1000, DDJ-FLX10 and DDJ-SX. The other profiles are best-effort built-in templates with the same full input/LED structure and a source note in the MIDI Learn panel; every control and light on them can be changed with Learn.

## Auto-detect and reconnect

- Plugging in a controller picks the matching profile from the MIDI port name. Longer, specific model names win over shorter family names (DDJ-FLX10 is not DDJ-FLX4 or DDJ-1000; XONE:K2 is not Xone:96).
- The chosen controller port is remembered (`freq.midi.activePort`) and used on the next launch.
- When there are several MIDI ports, the MIDI Learn panel has an **Active controller** picker.
- Unplug releases held notes and shift state, clears pending 14-bit encoders, and a reconnect creates a fresh engine with the saved mapping.
- Unknown controllers use the **LEARN ANY CONTROL** profile, so every input and every output light can be taught.

## Every control

The built-in DDJ-1000 / DDJ-RB input map and Learn actions cover:

- Transport: play/pause, cue (press and release), cue set, sync, master sync, master select, shift, quantize.
- Deck controls: key lock, slip, headphone cue (PFL), channel FX on/off, FX assign A/THRU/B, loop in, loop out, reloop, beat loop, loop half, loop double, clear hot cue.
- Pads: 8 hot cues, beat loop pads (0.25 to 32 beats), beat jump pads (-16 to +16 beats), Pad FX pads (echo, delay, reverb, flanger), sampler pads (play loaded samples, or open a file picker from the on-screen pad), roller pads, key shift pads (-3 to +4), and pad-mode cycle.
- Pad mode buttons: Hot Cue, Beat Loop, Beat Jump, Pad FX, Sampler, Roller, Key Shift. Hardware pad buttons and on-screen pads use the same pad mode state.
- Jog wheel: side rim nudge/pitch bend, top platter scratch and search; pitch bend buttons.
- Mixer: tempo/pitch fader (with 14-bit CC refinement), channel faders, crossfader, trim, EQ high/mid/low, filter, channel FX, beat FX select, beat FX beats, beat FX on/off, FX wet/level, FX next/previous, beat next/previous.
- Master and monitoring: master level, headphone cue, headphone mix, headphone level, mic level.
- Browsing and loading: browse knob (relative encoder), load A/B/C/D.

Shift layers: Shift + hot cue clears the hot cue, Shift + sync sets master, Shift + loop in halves the loop, Shift + loop out doubles the loop, Shift + beat loop reloops, Shift + play sends cue, Shift + pad mode cycles the pad mode. Any control can also be learned directly on the Shift layer.

## LEDs and lights

Feedback is driven from live app state for each profile:

- Play/pause, cue, sync, master, PFL, key lock, slip, quantize, loop in/out, reloop (blinks while a loop runs), beat loop.
- Track loaded and track queued lamps.
- 8 performance pad LEDs that follow the active pad mode (stored hot cue colours and playing blink in Hot Cue mode, active loop pad, active Pad FX, active key shift, loaded dim state for jump/sampler).
- Pad-mode select LEDs: one lit for the active mode.
- Channel FX lamp, latched Beat FX lamp where the profile has one, channel level meters (CC), master level meter (CC).
- Jog displays for DDJ-1000 class profiles (position, BPM, speed, time, cue marker, key, sync/master icons, ring light).
- Learned light targets cover every deck lamp above plus pad modes, pads, channel meter, Beat FX lamp and master meter, for decks A to D on 4-deck controllers.

No output is sent until a value changes. Messages that just arrived from the controller are suppressed as echoes for a short window so lights do not fight the hardware. Feedback keeps running while the window is unfocused or minimized (1.4.4 background work).

## MIDI Learn and mapping profiles

- The MIDI Learn modal shows the active controller name, verified/default badge, deck count, encoder mode, active port, known limits and source.
- **Input Learn:** click any row, then press or move the control on the controller. Right-click a row to clear its custom binding. A Shift-layer toggle learns shifted functions.
- **Light Learn:** pick a deck (A to D up to the profile deck count), pick any light target, press Learn, then press the button or move the LED control on the controller. Learned lights can be removed one at a time or all at once.
- **Mapping profiles:** name and save, export to a JSON file (`freq-midi-map` format v2), import from a JSON file, clear custom inputs, clear custom lights. Export includes input bindings, light bindings, active port and model. Import validates the file, warns when it was made for another controller model, and applies it to the current port.
- Legacy `freq.midiMap` and `freq.midi.lightProfiles` data is migrated on first load.
- Saving a mapping profile fires a mapping event so the input engine and feedback mirror reload immediately.

## Professional feel

- Per-port pure `MidiControllerEngine` handles input so it can be tested without hardware.
- 14-bit CC: MSB and its LSB (MSB + 0x20) are combined for pitch and continuous controls; 7-bit messages still work.
- Relative encoders: signed centre-64 or two's-complement modes per profile (Hercules uses two's complement); browse and jog decode correctly.
- No double triggers: duplicate note-on while a note is held is ignored; duplicate note-off is ignored.
- No stuck notes: held notes are tracked and a failsafe releases any note still held after 6 seconds.
- Learn captures the next MIDI message; incoming CC values are coalesced in the hook for smooth fader/knob response; pads fire on note-on and release on note-off.

## Virtual MIDI tests

Added `desktop/tests/controllerFull.test.ts` with a virtual MIDI port:

- The required Pioneer models and every requested brand detect to their profile; all 54 profiles have pads, lamps, limits and a full input map.
- DDJ-1000 built-in map covers every listed professional control.
- Shift layer from the hardware shift note, including release.
- 14-bit CC pairing and 7-bit fallback.
- Signed and two's-complement relative encoders.
- Duplicate note suppression and stuck-note release.
- Unknown controller: learn input, save, reload in a new engine, learn deck light and master meter, rename, export, import (with cross-model warning and bad-JSON rejection), clear.
- Roundtrip: virtual input play message -> app state -> LED output on the virtual port, plus channel meter value and settled-state silence.
- Feedback coverage for pad modes, pads, loaded/queued lamps and master meter across profile families.

## Version and release

- Studio version 1.4.5; Android versionName 1.4.5, versionCode 22.
- Release assets: Setup, Portable, blockmap, `latest.yml`, Android APK, and updated files under `releases/`.
- Auto-update feed stays on GitHub Releases and picks up 1.4.5 from 1.4.4.

## Checks done here

- `npx tsc --noEmit -p desktop/tsconfig.json` passed.
- `node --test desktop/tests/controllerFull.test.ts desktop/tests/controllerMap.test.ts desktop/tests/controllerProfiles.test.ts desktop/tests/midiOut.test.ts` passed: 33 tests, 33 pass.
- `npm --prefix desktop run build` passed (renderer + Electron main + preload).
- `npm run build` for the listener site passed.
- Browser visual check of the MIDI Learn panel could not run in this Linux build box because the cloud browser blocks the local preview URL. The panel was checked by typecheck, build and code review only.

## Needs a check on the owner's Windows PC

- DDJ-RB: every button, pad mode, jog, fader, knob and light with the real hardware, including Shift layers and pad colours.
- DDJ-1000 (if connected): four-deck controls, jog display, channel and master meters, pad modes.
- Any other controller on hand: plug in, check auto-detect, play, pads, lights, then test Learn, rename, export and import.
- Controller while Studio is minimized or another DJ app has focus, and reconnect after unplug/replug.
- Go Live streaming, old 1.4.4 to 1.4.5 in-app update prompt, and Live/DJ one-screen layouts.
