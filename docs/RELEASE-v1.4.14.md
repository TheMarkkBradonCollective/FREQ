# FREQ 1.4.14 — Channel team in FREQ Studio

FREQ 1.4.14 adds the Channel team to the Studio exe. The host can run a channel team from Studio the same way as the website, using the same server and rules. The website UI, browser `/desk`, phone app, relay and MIDI mapping are untouched. The black, charcoal and faded green look stays; the RGB DJ desk lights from 1.4.13 are unchanged.

## What is new in Studio

- **Channel team panel in the Go Live area.** On the On air page, press **Channel team** (also in **More**). The panel uses the same plain words as the site:
  - The owner types a `@username`, picks DJ, Producer or Moderator, and sends the invite.
  - Pending invites show with **Cancel invite**; accepted members show with a role picker, a **Desk commands** tick for producers, and **Remove**.
  - **You can** / **You cannot** lists come from the same role rules as the site.
  - Recent hosts show below the deck controls.
  - Producers get desk commands only when the owner ticks **Desk commands**.
- **Deck holders.** The owner picks who holds Deck A and Deck B. The same DJ on both decks is a solo show; two DJs is B2B. Empty means no one holds that deck. Only the owner or a DJ can be picked.
- **Deck locks in Studio.** Studio's own Deck A and Deck B honour the channel team locks:
  - A deck held by someone else is visibly locked with a plain line: `Locked to DJ A. Only the holder can load or play Deck A.`
  - The locked deck is dimmed and cannot be loaded, played or cued by mouse, keyboard or MIDI controller. A track already playing on a deck that becomes locked is paused.
  - The owner can still use a deck with no holder; a DJ member needs to be assigned to a deck.
  - Decks C and D, local login, signed-out use and an old server keep working normally without locks.
- **Handover.** The owner can hand Deck A or Deck B to another DJ during a show. Studio updates the deck lock and the on-air name right away, and the server posts the handover line in station chat and updates host history.
- **On air name.** The Studio On air page and the window title show the DJ on air, or `DJ A & DJ B` for B2B, from the live session. When no DJ is on air, they show the channel name. The title shows the on-air name with `On air` while the show is live.
- **Go Live and End show.** Pressing Go Live or End show in Studio marks the channel live session and host history through the existing channel-team API. The owner or a DJ can do this; other roles do not change the session.
- **Live sync.** While the Channel team panel is open it refreshes team and deck state every 4 seconds with one light request. When it is closed Studio refreshes every 12 seconds (and pauses while the window is hidden). A handover, new member or role change appears without restarting Studio.
- **Plain fallbacks.** If the account is signed out, has no channel, or the FREQ server is old, the panel shows a short plain line and everything else in Studio keeps working.

## What did not change

- No website UI, browser desk, Android app, relay or controller MIDI mapping changes.
- No RGB look changes; `dj-lights.css` and the Settings lights switch are untouched.
- No new animation loops or heavy polling. The panel is static CSS on the existing charcoal and faded green palette, and the new team module only subscribes where it is shown (On air page, open panel, DJ decks).
- Cloud and local login keep working as before.

## Version

Platform version **1.4.14** everywhere: root and desktop `package.json` + lock files, Android `versionName 1.4.14`, `versionCode 31`, `shared/version.test.ts`, and these notes. Release artifacts: Setup exe, Portable exe, Android APK, tag `v1.4.14`.

## Checks done

- Shared tests: **121 passed, 0 failed**.
- Desktop tests: **109 passed, 0 failed** (new `desktop/tests/team.test.ts`, 7 tests for deck locks, holder picker, on-air label and fallback, role permissions reuse, old API/no station messages and handover wording).
- Total: **230 passed, 0 failed**.
- Desktop type check (`npx tsc --noEmit -p desktop/tsconfig.json`): passed.
- Desktop renderer build (`npm --prefix desktop run build`): passed.
- Web production build (`npm run build`): passed.
- Browser preview of the desktop renderer at 1366×728 and 1280×720 with mocked channel-team responses: team panel opens from the On air page; invite, pending invites, members, deck holders, handover and recent hosts render; a handover updates the chips and title at once; with DJ A and DJ B holding a deck each, Studio's Deck A and Deck B show the lock line, dim their controls and refuse input; no page scroll at either size.
- Release workflow `release-all.yml` for `v1.4.14` (Android `versionCode 31`): builds Android, Windows Setup + Portable, publishes tag `v1.4.14`.

## What still needs the real exe on Windows

- A real signed-in FREQ account with a channel and a second account to accept an invite on the live site, inside the signed Setup or Portable exe on Windows.
- Real cloud login and cloud team API calls from Electron on Windows, including a real handover seen on another signed-in device and the chat line on the station page.
- Real Go Live / End show with FFmpeg, to see the live session and host history updated from an actual stream.
- Real library tracks loaded on a locked deck and a MIDI controller pressing load/play on a locked deck.
- Real speaker audio confirming a playing deck pauses when a handover locks it.
- Low-end laptop performance with the 4-second panel refresh left open during a long show.
