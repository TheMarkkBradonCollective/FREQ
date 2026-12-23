# FREQ 1.4.12 — friendly host desk, colour pads, full DJ desk on every laptop

FREQ 1.4.12 is a desktop Studio release. The website, browser `/desk`, Android listener and the relay/API are unchanged. The black, charcoal and faded green look stays everywhere.

## Host side: warm, plain and simple

- **On air page** is one friendly screen: "Hello, {name}!", one plain state line ("You're live, 12 listening." or "You're off air. Ready when you are."), and one big button: **Go live** / **Set up your show** / **End show**. A short helper line under the button says what happens next.
- **Your show** holds the show title and the line under it, the channel button and the share link. The old stream/encoder card is gone from the main view.
- **More** opens one panel with everything else, nothing removed: on the decks, invite a co-host, the station page picture, and broadcast details in plain words (people listening, sound quality, sound comes from, live for).
- **Listener chat** stays on the main screen with reactions and a bigger reply box.
- **Host desk** is three simple cards: what listeners see (title, line, preview), the set list with bigger add/move/remove buttons, and a right column with your microphone, on the decks, callers/polls/requests and station page details.
- Caller, poll and request labels use normal words ("Open the phone line", "Wait between calls", "Show again, votes can change").
- Old blue/orange button, tab and share styles on the desktop shell now use the faded green brand.

## DJ side: colour pads and a complete desk on small laptop screens

- **Colour pads**: eight vivid cue colours; loop pads glow green, beat jump sky, pad FX violet, sampler amber, roller pink, key blue. FX pads have their own colours and pad 8 is **HOLD** (keeps the selected FX on after you let go). Pad mode buttons light in their own colour. Active pads glow against charcoal and keep dark, readable labels.
- **No dead controls**: the disabled ROLL / LOOP / SPIRAL beat FX buttons and the disabled STEMS row are removed. Every FX button on a deck now runs a real engine FX (echo, delay, reverb, flanger, phaser, crusher, filter). Pad FX uses the same seven FX plus hold. All eight sampler pads load and play (before, only four played).
- **Jog wheel**: drag to scrub, or use the mouse wheel for small moves.
- **Small laptop screens (height 920 px and lower)**: the deck no longer hides the jog wheel, pitch fader, loops, beat jump, key lock, slip, PFL, quantize, FX row, mixer EQ/trim/filter knobs, channel assign, FX bar or crossfader options. The top bar and status bar get slimmer so every control fits in one window at 1366×728 and 1280×720 with no page scroll. Two-deck view stays non-scroll; the library scrolls inside its own table.
- The rest of the desk stays as shipped: waveforms and zoom, deck A/B (plus C/D), sync and master, beat grid and tap, hot cues, loops and reloop, beat jump, sampler, per-deck and mixer beat FX, EQ/filter/trim, crossfader and assign, master and cue controls, recording, library search/sort/crates/prepare/history, drag to deck, fast analysis, controller profiles (54) with lights and MIDI Learn, 3-channel picker, Go Live, co-host, background playback, controller in background and Lite mode.

## Version

Platform version **1.4.12** everywhere: web app `package.json`, `desktop/package.json` + lock, Android `versionName 1.4.12`, `versionCode 29`. Release artifacts: Setup and Portable exe, Android APK, tag `v1.4.12`.

## Checks done

- Tests: `node --test shared/*.test.ts desktop/tests/*.test.ts` — **shared 112 passed, desktop 98 passed, 210 total, 0 failed** (new `desktop/tests/padStyle.test.ts`, 5 tests).
- Desktop type check (`npx tsc --noEmit -p desktop/tsconfig.json`): passed.
- Desktop renderer build (`npm --prefix desktop run build`): passed.
- Web production build (`npm run build`): passed.
- Android build (`versionCode 29`, `versionName 1.4.12`): run by the release workflow on GitHub Actions.
- Browser preview of the desktop renderer at 1366×728 and 1280×720: On air page, More panel, Host desk and DJ desk fit the window; DJ page has no page scroll at either size. Loaded two generated WAV files, analysis set BPM (129.2 and 123.0 for 128 and 124 BPM test tracks), deck A played with live waveform, active pads and FX.
- Release workflow `release-all.yml` triggered for `v1.4.12` (Android `versionCode 29`) to build Setup, Portable, APK and tag `v1.4.12`.

## What still needs a real PC with hardware

- Real controller (DDJ-RB, DDJ-1000 and others), real MIDI lights, MIDI Learn and LED colours.
- Real audio through speakers and headphones: cue mix, split cue, mic, recording, Go Live, co-host on a second desk.
- The signed Windows Setup/Portable exe on a real laptop screen and the real ChromeOS/Android devices (auto-update, installer, fullscreen, Lite mode).
