# FREQ Studio (Windows)

FREQ Studio is the desktop app for hosts. It is not the public website.

FREQ Studio has three full screens. Use **DJ**, **Production**, and **Video** in the top bar (Alt+1 / Alt+2 / Alt+3). **Prod monitor** and **Video monitor** open those screens on a second display. Audio stays in the main window.

**DJ screen**

- Two decks by default, with Add deck up to four. A plugged-in controller sets the count from its model. The laptop mix runs with no controller.
- BPM, Camelot key, beat grid, tap tempo, and grid nudge
- Pitch with ±6/8/10/16/50% range, key lock, key shift, and pitch bend
- Sync and a tempo master, with quantize
- Hot cues, memory cues, slip, auto loops, manual in/out, beat jump
- Performance pads for cues, loops, jumps, the sampler, and key
- 3-band EQ, filter, channel faders, crossfader curves, and crossfader assign
- Beat FX (echo, delay, reverb, flanger, phaser, crusher, filter), headphone cue, mix recording
- Crates, a Prepare list, history, related tracks, and MIDI learn

**Production screen**

- What is on the air, large enough to read from the booth
- Voice lines, polls, requests, the set list, and stream input

**Video screen**

- Program preview (16:9) like OBS or Streamlabs
- **Sources** tab: add webcams and screen/window capture
- **Scenes** tab: choose what is live and layer sources
- Premium toggle for station title, accent, and video out to paying website listeners

Check **Separate DJ** when someone else is mixing. The decks on this computer mute. The production screen takes the DJ master from a capture card. FREQ DJ Studio, Serato, and Rekordbox can all feed that card.

**FREQ DJ Studio** is the separate Windows app for that DJ: the same DJ screen, without the production show. Route its master into the host's capture card.

Use the **Video** screen (Alt+3) like OBS or Streamlabs: a **Program** preview, a **Sources** tab to add cameras and displays, and a **Scenes** tab to stack what goes live. Premium listeners on the website can watch that program; everyone on WiFi still hears the audio.

The public site is served on the WiFi link so phones can listen.

## Hardware

The laptop is enough to mix and go live. Controller profiles still describe the USB audio device, and a recognized controller opens with its own deck count (two or four). MIDI learn on the DJ screen binds faders, pads, and buttons on this computer. Official Serato and Rekordbox mappings are not included.

**Separate DJ with a DDJ-RB:** Install the Pioneer driver → mix in FREQ DJ Studio, Serato, or Rekordbox → select the controller **rec/master** on the production screen → Go live.

## Build the `.exe` (on Windows)

```bash
cd desktop
npm install
npm run dist:win
npm run dist:dj:win
```

`dist:win` builds FREQ Studio. `dist:dj:win` builds FREQ DJ Studio.

Outputs in `desktop/release/`:

- `FREQ-Stream-0.1.0-win-x64.exe` — NSIS installer
- `FREQ-Stream-0.1.0-Portable.exe` — portable executable

Cross-building from Linux may require Wine/NSIS; **building on your Windows PC with the DDJ-RB connected is the most reliable path.**

## Development

```bash
cd desktop
npm install
npm run dev
```

On Linux/macOS, device scan uses mock entries; streaming requires Windows DirectShow.

## Icecast

Example local Icecast mount:

- Host: `localhost`
- Port: `8000`
- Mount: `/live.mp3`
- User: `source`
- Password: (your `source` password)

## Add controller support

Create `controllers/profiles/my-controller.json`:

```json
{
  "id": "my-controller",
  "name": "My Controller",
  "match": {
    "midiPortSubstrings": ["Brand Model"],
    "audioDeviceSubstrings": ["Brand USB Audio"]
  },
  "audioHints": ["Optional setup notes"]
}
```

Rescan in the app — no code changes required.

## Bundled dependencies

- **FFmpeg** (via `ffmpeg-static`) for capture/encode
- **MIDI / USB detection** via Windows PnP queries (no native add-on required)
