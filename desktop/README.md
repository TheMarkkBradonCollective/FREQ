# FREQ Host Studio (Windows)

FREQ Host Studio is the desktop app for hosts. It is not the public website.

FREQ Host Studio has the show screens. **Pop out** opens the current tab on a second display. Audio stays in the main window. DJ, sound, and video each have their own studio app: FREQ DJ Studio, FREQ Sound Studio, and FREQ Video Studio.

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
- Station title and accent on the program frame

Check **Separate DJ** when someone else is mixing. The decks on this computer mute. The production screen takes the DJ master from a capture card. FREQ DJ Studio, Serato, and Rekordbox can all feed that card.

**FREQ DJ Studio** is the separate Windows app for that DJ: the same DJ screen, without the production show. Route its master into the host's capture card.

Use the **Video** screen (Alt+3) like OBS or Streamlabs: a **Program** preview, a **Sources** tab to add cameras and displays, and a **Scenes** tab to stack what goes live. Extended features may later require an activation key in the `.exe`; for now everything in Studio is unlocked.

The public site is served on the WiFi link so phones can listen.

## Hardware

The laptop is enough to mix and go live. Controller profiles still describe the USB audio device, and a recognized controller opens with its own deck count (two or four). MIDI learn on the DJ screen binds faders, pads, and buttons on this computer. Official Serato and Rekordbox mappings are not included.

**Separate DJ with a DDJ-RB:** Install the Pioneer driver → mix in FREQ DJ Studio, Serato, or Rekordbox → select the controller **rec/master** on the Sound desk. The producer goes on air from FREQ Producer Studio.

## Build the `.exe` (on Windows)

```bash
cd desktop
npm install
npm run dist:win
npm run dist:dj:win
```

`dist:win` builds FREQ Host Studio. `dist:dj:win` builds FREQ DJ Studio.

Outputs in `desktop/release/`:

- `FREQ-Host-Studio-{version}-Setup.exe` — NSIS installer
- `FREQ-Host-Studio-{version}-Portable.exe` — portable executable

The current public release is **1.2.0**. The same pattern names every other studio installer.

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
