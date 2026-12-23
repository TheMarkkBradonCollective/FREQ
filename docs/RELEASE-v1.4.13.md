# FREQ 1.4.13 — RGB lights on the DJ desk

FREQ 1.4.13 is a desktop Studio release. Only the DJ view of the Studio exe changed. The website, browser `/desk`, Android listener, relay, API and controller MIDI code are unchanged. The black, charcoal and faded green body stays the base.

## What lights up

- **One fixed colour per control group.** Every button on the DJ desk has a soft coloured backlight while off (charcoal with a dim coloured edge) and a clear glow with a white label when on:
  - PLAY: mint green. CUE and PFL: amber. SYNC: sky. MASTER: gold.
  - Loop buttons: mint. Beat jump: sky. Key lock: blue. Slip: pink. Quantize: lime.
  - Deck FX buttons: their own FX colours (same as the FX pads). FX ON and HOLD: green.
  - Mixer Beat FX bar and step buttons: violet. Channel assign: A mint, THRU grey-green, B sky.
  - Pad mode selectors: each mode keeps its colour from the pads (hot cue rose, loop mint, jump sky, FX violet, sampler amber, roller pink, key blue).
  - Top bar buttons (decks, sampler loop, MIDI monitor, waveform zoom) use faded green; REC glows red when recording.
- **Knobs stay clean.** TRIM, HI, MID, LOW and FLT get a slim level ring around the dial that moves with the value. The ring colour runs green (low) to amber (middle) to red (high).
- **Faders.** Channel faders, mic, master and pitch show a coloured edge glow on the track; the thumb glows and the filled part follows the fader position. Channel A is mint, channel B is sky, mic is amber, master and pitch are green. The crossfader fills A mint from the left to B sky with a glowing thumb at the mix point.
- **Meters.** Channel level meters and the two master meters are 24-segment LED bars with graded colour: green to 60%, amber to 82%, then red, with a white peak hold. They stay on the existing single-canvas meter code and still sleep when idle.
- **Pads.** The 1.4.12 mode colours stay. Idle pads have a faint colour backlight; active pads glow brighter. The HOLD pad uses clean white light in the same style.
- **Calm switch.** Settings → **Desk lights** has a switch: **RGB lights on the DJ desk**. It is on by default. Turn it off for a plain green and charcoal desk (green pads, no rings, no glows, old green meters). The setting is saved on this computer.

No animation loops or new timers were added. The lights are static CSS; Lite mode turns off the one small drop-shadow on the knob rings.

## What did not change

- No behaviour changes: every button, pad, knob, fader, meter and MIDI mapping works as in 1.4.12. Controller MIDI code was not touched.
- The DJ desk still has no page scroll at 1366×728 and 1280×720.
- Website, browser desk, Android app, relay and API are untouched.

## Version

Platform version **1.4.13** everywhere: root and desktop `package.json` + lock files, Android `versionName 1.4.13`, `versionCode 30`, `shared/version.test.ts`, and these notes. Release artifacts: Setup exe, Portable exe, Android APK, tag `v1.4.13`.

## Checks done

- Tests: `node --test shared/*.test.ts desktop/tests/*.test.ts` — **shared 121 passed, desktop 102 passed, 223 total, 0 failed** (new `desktop/tests/lights.test.ts`, 4 tests for colours, meter bands, knob levels and on/off class).
- Desktop type check (`npx tsc --noEmit -p desktop/tsconfig.json`): passed.
- Desktop renderer build (`npm --prefix desktop run build`): passed.
- Web production build (`npm run build`): passed.
- Browser preview of the desktop renderer at 1366×728 and 1280×720: lights on by default; buttons, pads, rings, faders and meters lit; two test tracks loaded, analysed and played; active lights for PLAY, SYNC, MASTER, loops, key lock, slip, PFL, quantize, FX + HOLD. No page scroll at either size. Settings switch off removes all lights and restores the green desk; switch on brings them back.
- Release workflow `release-all.yml` for `v1.4.13` (Android `versionCode 30`): builds Android, Windows Setup + Portable, publishes tag `v1.4.13`.

## What still needs the real exe on Windows

- The signed Setup and Portable exe on a real laptop screen: real GPU rendering of the glows, Lite mode on a low-end laptop, and battery/CPU cost on real hardware.
- Real audio meters with a mastered track at full level (to see the amber and red LED segments live), real speakers and headphones.
- Real controllers: pads, knobs, faders and LED feedback on hardware (MIDI code unchanged).
