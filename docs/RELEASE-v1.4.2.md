# FREQ Studio 1.4.2

FREQ Studio 1.4.2 makes the DJ track list taller and the app run much smoother, especially with a DDJ-RB controller connected.

## Track list

- The track list now fills the rest of the window. At 1280x720 you see 9 full tracks; at 1920x1080 you see 9 full tracks with all decks open.
- Each row shows the full song title and artist on two lines. Text only cuts at the end, and the full title and artist show on hover. BPM, key, rating and length stay on the row.
- The section header shows the track count. Use the split handle above the list to resize it, double-click the handle to reset it, and press HIDE to collapse it to a count bar. FREQ remembers the size and the collapsed state.
- The DJ screen fits the window with no page scroll at 1280x720 and 1920x1080.

## Speed and lag

- Track rows are memoised and the long list is virtualised. Only rows near the viewport render.
- Waveforms reuse buffers and cache static overview columns. They stop drawing when the deck is at rest and wake when playback starts.
- Meters draw on a canvas and run at 30 fps at most. They drop to a slow poll and sleep when levels are idle.
- Cover art is decoded once and kept as a 96 px thumbnail. Library images load lazily.
- Added tracks analyse two at a time, so adding a big folder no longer decodes many songs at once.
- MIDI continuous controls (faders, knobs, jog, pitch) batch to one update about every 30 ms. Jog movement is accumulated. Buttons still act at once.
- MIDI monitor rows and the test lamp only update while the MIDI Monitor is open. Controller LED feedback walks the full state at 20 Hz while playing and at 5 Hz when idle, and sends a value only when it changes.

## Controller slowdown and crash fix

The DDJ-RB made Studio crawl because every raw MIDI CC message set React state in the desk, which re-rendered the whole DJ screen. A pitch CC message also hit a React crash: the deck timer wrote text into nodes that React owned, so the next re-render threw `removeChild` and blanked the screen. The timer text nodes are now owned only by the timer loop and the deck animation loop restarts when playback starts.

Measured on a 300-track library in headless Chromium at 1280x720, production build, with a 120 Hz DDJ-RB CC stream (jog, fader, pitch, EQ, crossfader, filter):

| Measure | 1.4.1 | 1.4.2 |
| --- | --- | --- |
| Startup to usable | ~0.4-0.5 s | ~0.4-0.5 s |
| Idle CPU, no controller | 10.7-10.9% | 7.8-8.1% |
| Idle CPU, with controller | 49-54.5% | 17.7-19.3% |
| Playing CPU, with controller | crashed to a blank screen | 26.6-27.0% |
| JS heap, idle no controller | 18.8 MB | 17.7-18.0 MB |
| List scroll 1280x720 | 27.4 ms avg | 22.2-22.6 ms avg |
| Visible tracks at 1280x720 | 2 | 9 |
| Visible tracks at 1920x1080 | 2 | 9 |

Frame time while playing with the controller: 22.0-22.6 ms average, 33.4 ms p95.

## Files

- `FREQ-Studio-1.4.2-Setup.exe` (recommended; auto-update uses this file)
- `FREQ-Studio-1.4.2-Portable.exe`
- `latest.yml` and `FREQ-Studio-1.4.2-Setup.exe.blockmap` (used by auto-update)

Install 1.4.2 by hand one time. Later releases update themselves.
