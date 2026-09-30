# FREQ Stream (Windows desktop)

Desktop broadcaster for FREQ. The Windows app loads the **full FREQ website** (listen, accounts, billing, station settings) and adds **PC broadcast** controls (DJ USB audio → Icecast). The public website build does not expose those controls.

On launch it also serves that site on your WiFi (port **8787**, or the next free port). The **WiFi test** bar shows `http://<your-lan-ip>:8787` so other devices on the same network can open FREQ. Allow FREQ on private networks if Windows Firewall asks.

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
```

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
