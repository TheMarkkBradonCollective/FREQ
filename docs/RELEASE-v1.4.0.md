# FREQ Studio 1.4.0

FREQ Studio 1.4.0 brings the new studio look, the rebuilt DJ desk and automatic updates.
It also includes every live fix from 1.3.9.

## New look

- New design system, top bar and shell navigation across all desks.
- Album art and a loaded-track display on the DJ desk.
- Smooth, detailed waveforms with zoomed views.
- Bigger decks with a clearer mixer and library.

## Controllers

- Controller profiles for common Pioneer and other DJ controllers.
- DDJ-RB lights are fixed.

## Auto-update

- FREQ Studio now checks GitHub Releases after start and every 3 hours.
- Downloads run in the background. A calm "Update ready" notice offers **Restart and update** or **Later**.
- The update never installs during a live show. It waits until you go off air, installs on the next normal restart, or when you press the button.
- Settings has an **App updates** row with the current version, **Check for updates now**, the last check result and a link to the release.
- Offline use is unchanged. A failed check shows one small notice per session.

**Note:** 1.4.0 is the first build with auto-update. Install 1.4.0 by hand one last time. Future releases update themselves.

## Included from 1.3.9

- Go Live no longer stops at once with "FFmpeg exited with code null".
- Public listeners play from the HTTPS FREQ relay, with no local network prompt.
- Listener player shows connecting, live, buffering and error states.
- Lighter while live: audio capture on the audio thread and background folder analysis paused during a show.

## Files

- `FREQ-Studio-1.4.0-Setup.exe` (recommended; auto-update uses this file)
- `FREQ-Studio-1.4.0-Portable.exe`
- `latest.yml` and `FREQ-Studio-1.4.0-Setup.exe.blockmap` (used by auto-update)
