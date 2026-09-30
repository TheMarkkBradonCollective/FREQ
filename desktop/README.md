# FREQ Studio (Windows)

FREQ Studio is the desktop app for hosts. It is not the public website.

Hosts use it to:

- Load music from the computer onto four decks, with pitch, a crossfader on A/B, and levels on C/D
- Add a microphone
- Use a DJ controller (DDJ-RB and the other profiles) as the master input
- Go live on your WiFi (no account) so phones on the same network can listen via the link in the top bar or the FREQ Listener APK
- Run the show with them: open voice lines, answer or decline, hang up, start and bring back polls, show the library, take requests, and publish the set list
- Check **Separate DJ** when someone else is mixing. The decks leave this desk. The host keeps the show controls, the mic, and a master level for the DJ audio coming in on a capture card

**FREQ DJ Studio** is the separate Windows app for that DJ: four decks, pitch, crossfader, mic, and a master output. Route that master into the host's capture card. Serato and Rekordbox can feed the same capture card.

Premium hosts can also turn on a camera and design the station look. That video view is only for premium members on the website. Every listener can still hear the audio.

The public site is served on the WiFi link so phones can listen. The Studio window itself stays the mixing desk.

## What this is (and is not)

| FREQ Stream | Serato / Rekordbox |
|-------------|-------------------|
| Captures master audio + sends to Icecast | Full DJ engine + licensed hardware maps |
| Uses controller **USB audio interface** | Controls decks, pads, jog wheels in-app |
| Extensible JSON **profiles** | Closed, vendor-specific |

**Recommended workflow for DDJ-RB:** Install Pioneer/Rekordbox drivers → DJ with Rekordbox (or any DAW) → select the DDJ-RB **rec/master** input in FREQ Stream → Go live.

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
