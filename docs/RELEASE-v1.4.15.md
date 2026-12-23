# FREQ 1.4.15 — Soft DJ desk lights in FREQ Studio

FREQ 1.4.15 tones down the DJ desk RGB lights from 1.4.13. The desk now reads like a dark, professional mixing console: near-black panels, dark button fills, only a faint tint of each colour, thin muted rings and small soft accents. Every colour group and every working feature stays. The website, browser desk, phone app, relay, MIDI and channel team panel are untouched.

## What changed on the DJ desk

- **Two light levels, saved on this computer.** Settings → Desk lights keeps the **RGB lights on the DJ desk** switch and adds one **Lights level** control with **Soft** and **Bright**. **Soft** is the new default. **Bright** keeps the 1.4.13 look. The choice is stored per computer. Nothing else in Settings changes.
- **Darker buttons.** Idle buttons are near-black charcoal with almost no colour tint. Lit buttons use a dark tinted fill, a thin bright edge and a small soft glow instead of a wide halo. Labels stay readable in soft white, slightly dimmer than 1.4.13.
- **Cut glow.** Glow radius and brightness are roughly half to two thirds of 1.4.13. Lit controls do not bloom into their neighbours. Momentary presses and recorder state keep small, calm accents.
- **Muted knob rings.** The ring is a thin line inset closer to the knob. The idle track is barely visible dark grey-green. The fill grows green, then amber, then red at low brightness, with no thick coloured band and only a faint drop shadow.
- **Calmer meters.** Soft meters use thinner lit segments with a bigger gap and a narrower lit strip, dimmer unlit segments, and low-brightness green, amber and red bands with a muted white peak. Quiet tracks look almost dark. Bright meters keep the 1.4.13 look.
- **Quiet faders and crossfader.** The filled part of each fader is a dim tinted line, not a lit tube. The thumb has a small soft glow. The crossfader keeps the A-to-B tint from left to right at low brightness.
- **Faint pads and pad modes.** Idle pads have very little backlight and a thin coloured top strip. Lit pads use dark tinted fills, thin bright edges and a small glow. Pad modes share the same calm treatment. The HOLD pad is a dim white accent, not a bright white fill.
- **Beat FX bar and header.** The mixer FX bar uses a dim violet accent; the desk header lights have small glows.
- **Calm mode unchanged.** Turning the RGB switch off still returns the green and charcoal desk. Decks, mixer, knobs, faders, pads and labelled controls work as before.
- **Light on a low-end laptop.** The rework is static CSS only, with no animation loops or extra scripts. Layout, spacing and control sizes are unchanged, so the desk still fits 1366×728 and 1280×720 with no page scroll.

## What did not change

- No behaviour, audio, library, controller, MIDI, relay or channel-team changes.
- No website UI, browser desk or Android app changes.
- No new settings beyond the Lights level control under Desk lights.
- Bright keeps the 1.4.13 CSS block; the 1.4.13 knob ring, fader glow, pad glow and bright meter palette are available again from Settings.

## Version

Platform version **1.4.15** everywhere: root and desktop `package.json` + lock files, Android `versionName 1.4.15`, `versionCode 32`, `shared/version.test.ts`, and these notes. Release artifacts: Setup exe, Portable exe, Android APK, tag `v1.4.15`.

## Checks done

- Shared tests: **121 passed, 0 failed**.
- Desktop tests: **112 passed, 0 failed**. The lights tests now cover the Soft and Bright palettes, meter bands at both levels, thinner Soft meter gap and inset, Soft as the default, Bright saved and remembered, invalid values falling back to Soft, the html `dj-lights-soft` / `dj-lights-bright` classes with lights on and off, and the Soft/Bright/calm blocks in `dj-lights.css`.
- Total: **233 passed, 0 failed**.
- Desktop type check (`npx tsc --noEmit -p desktop/tsconfig.json`): passed.
- Desktop renderer build (`npm --prefix desktop run build`): passed.
- Web production build (`npm run build`): passed.
- Browser preview of the desktop renderer with two real tracks loaded and playing, meters active, FX pad and HOLD pad lit: 1366×728 screenshots of **Soft** and **Bright**; both keep the desk on one page with no scroll. At 1280×720 both levels also have no page scroll.
- Settings → Desk lights buttons Soft and Bright switch the desk at once, update the html classes, and save to `localStorage`; Bright is active only when chosen, and Soft is restored as the default. Lights remain on/off as before.
- Release workflow `release-all.yml` for `v1.4.15` (Android `versionCode 32`): builds Android, Windows Setup + Portable, publishes tag `v1.4.15`.

## What still needs the real exe on Windows

- The signed Setup and Portable exe on a real Windows desktop: confirm the Soft default on first launch, switch to Bright and back, close and reopen the app, and check the stored level survives.
- Real speakers and a real audio input on Windows: confirm the Soft meter segments, active bands and white peak hold look right at live levels, not only with preview audio.
- Real mouse press, hover and keyboard focus on the installed exe: confirm the small glow and thin edges look calm at 100% and high-DPI display scaling.
- A mid-show check on a low-end laptop: confirm the static CSS look and the 30/60 fps waveforms stay smooth with the new styles.
- Real MIDI controller feedback lights, phone app and relay: unchanged by this release, but not exercised by the browser preview.
