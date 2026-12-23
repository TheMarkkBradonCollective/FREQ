# FREQ Studio 1.4.4

FREQ Studio 1.4.4 keeps the controller alive while you work in another app, fits the Live page on one screen with no page scroll, tightens the DJ desk to one screen, opens full screen by default, and merges the old tabs into five clear desks.

## Controller in the background

- MIDI input now lives at the top of Studio, not only inside the DJ tab. `useMidi` and `useMidiFeedback` are lifted from `DjWorkspace` to `StudioApp`, so decks, play, cue, loops, faders and knobs respond on every tab and while the window is unfocused or minimized.
- Nothing stops MIDI input on window blur or hide. The `document.hidden` skip in `useMidiFeedback` was removed, so controller lights and motor state keep updating.
- Electron main process turns off Chromium background throttling:
  - `backgroundThrottling: false` on the main and pop-out windows.
  - `webContents.setBackgroundThrottling(false)` on the main window.
  - Switches: `disable-background-timer-throttling`, `disable-backgrounding-occluded-windows`, `disable-renderer-backgrounding`, `disable-features=CalculateNativeWinOcclusion`.
- When the DJ desk is popped out, the pop-out window owns MIDI and the main window ignores it, so one controller message never fires twice.
- The UI reads the same desk state when you come back to the window.

## Live page: no page scroll

- New **Live** page holds the On Air, Host and Setup tabs inside it.
- The On Air tab is a single-screen dashboard with six cards:
  - **Show**: station name, handle, on-air clock, Go on air / Go off air, show title and subtitle, share link.
  - **Now playing**: current track, deck status, controller activity, all deck cards.
  - **Stream**: listener count (polled from `/api/stations`), encoder bitrate and sample rate, source, on-air time, stream state.
  - **Live visual**: compact live visual panel.
  - **Chat & reactions**: listener comments from the station chat (`/api/chat`), reaction counts (🔥 ❤️ 💯 👏 🎧), one-click reaction send and host reply.
- The page itself does not scroll. Only the chat message list scrolls inside its card.
- Responsive rules fit a laptop (around 1366×768) and a large monitor: three columns on wide screens, two columns under 1120 px, tighter spacing under 760 px high.

## DJ desk: no page scroll

- Two-deck DJ desk keeps the decks, waveforms, mixer, transport, loops and FX visible together.
- FX stems and FX bar are no longer hidden on shorter screens; only non-essential jump buttons and the deck foot are hidden under 920 px height.
- The page frame is locked with `overflow: hidden`; the track library keeps its own inner scroll.

## Full-screen desktop window

- The Studio window opens full screen (`fullscreen: true`) on the primary display, with a minimum usable size of 800×520.
- `ready-to-show` confirms full screen after the renderer loads.
- **F11** toggles full screen if a windowed view is wanted.
- Layout rules shrink the top bar and cards on smaller screens.

## Merged tabs

The old top bar (On air, DJ, Host, Sound, More → Broadcast, Digital, Moderation, Producer) is replaced by five short tabs:

| Top tab | Inner tabs | Old desk |
| --- | --- | --- |
| **Live** | On Air, Host, Setup (producer); Host, Join (host); Join (other roles) | On Air + Host + Setup |
| **DJ** | — | DJ |
| **Sound** | Mix, Stream | Production + Broadcast |
| **Audience** | Chat & viewers, Highlights & posts | Moderation + Digital |
| **Station** | Crew & rundown, Settings | Producer + Settings |

- The Settings gear opens Station → Settings.
- Old `?screen=` values still work: `station`/`host`/`show`/`onair` → Live, `production`/`broadcast` → Sound, `moderation`/`digital` → Audience, `producer` → Station. Pop-out windows follow the new screens.
- Alt+1..5 switch Live, DJ, Sound, Audience, Station.
- **Producer and AI**: there is no AI tab or AI tool set in Studio, the shared code, the Worker or the functions code today, so Producer was not moved into an AI tab. It sits with Settings under **Station**, where crew, rundown and station setup already belong. If AI tools are added later, they can become their own tab.

## Version and release

- Studio version 1.4.4; Android versionName 1.4.4, versionCode 21.
- Release assets: Setup, Portable, blockmap, `latest.yml`, Android APK, and updated files under `releases/`.
- Auto-update feed stays on GitHub Releases and picks up 1.4.4 from 1.4.3.

## Checks done here

- `npx tsc --noEmit -p desktop/tsconfig.json` passed.
- `npm --prefix desktop run build` passed (renderer + Electron main + preload).
- `npm run build` for the listener site passed.
- Browser visual check of the new Live layout could not run in this Linux build box because the cloud browser blocked the local preview URL. Layout was checked by code and CSS review only.

## Needs a check on the owner's Windows PC

- DDJ-RB with rekordbox focused and with Studio minimized: play, cue, loops, faders, knobs, lights and state catch-up when Studio regains focus.
- Full-screen startup on the real desktop and monitor sizes; F11 toggle.
- Live page fit with no page scroll at 1366×768 and on the big monitor, with a real show, station chat and visual.
- DJ page fit on one screen with the track library open.
- Go Live streaming and the old 1.4.3 → 1.4.4 in-app update prompt.
