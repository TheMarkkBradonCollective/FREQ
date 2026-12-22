# FREQ Studio (Windows)

**FREQ Studio** is the one Windows app for every radio desk: Producer, Host, DJ, Sound, Broadcast, Digital, and Moderation.

Sign in on the **Station** tab, pick your desk, then open the station (Producer) or join with the station ID, FREQ username, and connect key (everyone else). **Pop out** follows the open tab. Audio stays in the main window.

The **Sound** tab is the mix desk. The producer goes on air from Station. Other desks do not start a second station. FREQ is radio only: there is no video desk or video studio.

## Build

```bash
cd desktop
npm ci
npm --prefix .. ci
npm run dist:win
```

Outputs in `desktop/release/`:

- `FREQ-Studio-{version}-Setup.exe` — NSIS installer
- `FREQ-Studio-{version}-Portable.exe` — portable executable

The installer bundles the listener web build for WiFi share (port **8787**) when the producer starts the station lobby.

## Dev

```bash
cd desktop && npm run dev
```

Use `?role=producer` on the URL for quick testing, or sign in on Station like production.
