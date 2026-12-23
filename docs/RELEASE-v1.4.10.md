# FREQ 1.4.10 — remote co-host control

FREQ 1.4.10 lets a station owner invite a Co-host or Producer who controls the live show from another computer, phone browser or location, without sharing the owner password or stream key. The owner keeps every owner-only power and can revoke a co-host live at any time.

The black and faded-green look, channels, Studio desks, live relay, Android playback and every existing feature stay.

## Roles

- **Owner** — everything. Keeps delete channel, change handle, billing, invite/revoke co-hosts and remove-owner controls. None of these are available to a co-host token.
- **Co-host** — load deck A/B, play/pause/cue, FX, channel faders/crossfader/assign, see Deck A/B state and the owner controller (read-only), start/stop the live relay, read and moderate station chat, and post in station chat.
- **Producer** — read + chat only. Can read the desk state and post in station chat. Deck, FX, mix, Go Live and moderation commands are refused by the API (`403 role_forbidden`) and locked in the console.

## Invite flow

1. In **FREQ Studio**, open the **Live** tab and press **Co-hosts & invite links**, or open the **Station** tab and use the **Co-hosts** panel. The owner can also open the station page while signed in and use the **Co-hosts** tab.
2. Choose the role (Co-host or Producer), optionally type a FREQ username or email, choose the expiry (default **24 hours**; 1 hour and 7 days also offered) and leave **Single use** checked.
3. Press **Send invite link** (or **Create invite link** with no username/email) and copy the link. The link contains a one-time random invite token — never the owner password, stream key or session token.
4. The invited person opens the link in any browser, signs in (or creates) their own FREQ account, and the invite is claimed automatically. The link works once by default, expires, can be revoked before first use, and is refused if it targets a different account.
5. The panel lists current co-hosts with role, online/expired state and a **Revoke** button, unused invite links with **Revoke link**, and the action log.

## Browser co-host console

- Opens at the station link (`/?station=<id>`) when a co-host session is saved; works on desktop and phone browsers with no install.
- Live cards for **Deck A** and **Deck B**: track, artist, position, duration, playing state, BPM, key, FX state, progress bar.
- Transport **Play / Pause / Cue**, per-deck **FX on/off**, track **Load** from the owner Studio library, FX type/beats/wet, **channel faders A–D**, **crossfader** and channel assignment.
- **Owner controller** read-only card (name and connected state reported by Studio).
- **Go Live / Go Off Air** buttons for the real relay; disabled when the owner Studio bridge is offline or the role is Producer.
- **Station chat** with posting for both roles; Co-hosts get **Remove**, **Block sender** and **Unblock**. Producer sees no moderation buttons.
- Polls state about twice a second (Studio polls the command queue every ~550 ms, console every 600 ms), so changes appear in about a second.
- Header shows **Driving: Owner (name)** or **Driving: Co-host name / Producer name**, live/off-air state and the station's current driver from the station catalog.

## Auth, safety and consistency

- Co-host access uses a station-scoped HS256 JWT (`typ: "cohost"`, membership id, role, expiry) obtained by claiming the invite with the person's **own FREQ session**. The owner's account token is never sent to the co-host browser.
- Every co-host API request verifies the signature, token expiry and the live `station_cohosts` row. Revoking a co-host or passing the invite/membership expiry refuses the very next request, even if an old token has not expired on its own.
- Invite tokens are stored only as SHA-256 hashes. The raw link is shown once at creation.
- Commands are queued in `station_cohost_commands` with a monotonic `seq`; Studio applies them in order, acks them with the resulting snapshot, and never toggles blindly: **play** checks playing state, **pause** is idempotent, and loads are applied in order. Last transport action wins and no track load is lost. State revisions increase on every Studio publish.
- **Action log** (`station_cohost_actions`) records who, what and when for invites, claims, revocations, every command, rejected Producer control attempts, co-host chat posts, deletes/blocks/unblocks and owner invite/revoke actions. Shown in the Studio Co-hosts panel and on the station page Co-hosts tab for the owner.
- **Rate limits** live in `station_rate_limits`: commands 45/10 s per member, co-host chat 12/10 s, moderation 40/10 s, public chat 8/10 s per account/station, invite creation 30/hour per owner, claim attempts 20/10 min, invite checks 60/min per IP.
- Station chat is stored in `station_chat_messages` with soft delete and `station_chat_blocks`; public station pages now post and read the same chat when not on a local Studio WiFi session.

## Relay, background Studio and driver

- Co-host relay and transport commands are executed by the owner's running **FREQ Studio** through the same `window.freqStream.startStream`/`stopStream` and Web Audio desk the owner uses, so the real public relay carries the show even when the owner is idle or away from the desk.
- When one or more co-hosts are active, closing the Studio window **hides it to the system tray** instead of quitting: the renderer keeps running (background throttling is off), FFmpeg keeps receiving PCM, and the relay keeps going. A tray balloon says the Studio is still on air; the tray menu can reopen Studio or quit (which stops the show). Reopening Studio shows a banner that it stayed on air in the background.
- The co-host console shows **“Owner Studio window is closed. It stays on air in the background for co-hosts…”** while `studioWindowClosed` is set. If Studio really exits or loses the network, the console reports **Owner Studio is offline**, stops showing controls as usable, and keeps chat available.
- **Driving** label is stored with the station state and published to `/api/stations`. Studio shows it in the top bar; the station page shows it on the hero badge. Owner manual desk/go-live changes flip the driver back to Owner.

## Database

Migration: `db/migrations/20261225_cohost_control.sql` (also appended to `db/schema.sql`). Tables: `station_cohosts`, `station_cohost_invites`, `station_cohost_commands`, `station_cohost_state`, `station_cohost_actions`, `station_chat_messages`, `station_chat_blocks`, `station_rate_limits`. The API ensures the same tables once per isolate (`ensureCohostSchema`), so a deploy works before a manual migration.

## Checks done

- Shared/unit tests (`node --test shared/*.test.ts`): **59 passed** (49 existing + 10 new in `shared/cohost.test.ts`), covering invite create/defaults/expiry/revoke/single-use/target checks, role permissions, Producer refused every control command, revoked and expired co-host tokens refused immediately, command validation, action log entries and descriptions, driver resolution and snapshot normalization.
- Desktop tests (`node --test desktop/tests/*.test.ts`): **93 passed**.
- Web production build (`npm run build`): passed.
- Desktop TypeScript (`npx tsc --noEmit -p desktop/tsconfig.json`): passed.
- Desktop build (`npm --prefix desktop run build`, renderer + Electron main + preload): passed.
- API/Worker TypeScript (`npx tsc --noEmit --strict ... functions/api/[[path]].ts functions/api/cohost.ts worker/index.ts`): passed.
- Worker dry-run bundle (`npx wrangler deploy --dry-run`): passed.
- Release workflow for 1.4.10: see release section (filled after publish).

## How to test by hand (needs owner's Windows PC + second FREQ account)

1. Sign in as the owner on the Windows PC, open Studio, select a channel with tracks in the library. Open Live → **Co-hosts & invite links** (or Station → **Co-hosts**). Create a **Co-host** invite for the second account's handle/email (default 24 h, single use) and copy the link.
2. On another computer or phone browser, sign in as the second account, open the link, and accept. The console should open with Deck A/B, mixer, controller card, chat and Go Live.
3. Press Play/Load/FX/faders on the co-host console. Studio should move within about a second, the station page driver should show **Co-host <name>**, and every action should appear in the owner action log in Studio and on the station page Co-hosts tab.
4. Press **Go Live** as the co-host (with the owner doing nothing on the desk). Check the public station page and listen: the real relay should carry the show. Then press **Go Off Air**.
5. Close the owner Studio window (X) while the Co-host is active: the window should hide to the tray, a tray balloon should say it is still on air, and the console should show the “Studio window is closed” banner. Start playback/Go Live from the console and confirm listeners still hear audio. Reopen from the tray: Studio should show the “stayed on air” banner. Quit from the tray: the console should switch to “Owner Studio is offline” within a few seconds.
6. Create a **Producer** invite with the second account (or another test account). Confirm Deck, FX, fader and Go Live controls are locked, chat posting works, moderation buttons are hidden, and a direct API command call returns 403. Delete a listener chat message and block/unblock a listener from a Co-host console.
7. Press **Revoke** on the active Co-host in Studio. The console should switch to **Co-host access ended** on its next request (under a second), and further commands must fail. Try an expired or revoked invite link: it must refuse to claim.
8. Two co-hosts at once: press Play on A from both, then Pause/Play from each; final state must match the last action and no deck load may be lost.
9. Confirm a co-host token cannot open `/api/account`, `/api/channels`, `/api/station-cohosts` (invite/list/revoke) or billing — all should return 401/403.

What still needs that manual run: real second-account sign-in in production, real audio through the relay with the Studio window hidden to the tray, a physical phone browser check, and Electron tray/balloon behaviour on Windows. None of those can be executed in this Linux cloud workspace.

## Release assets

_(Filled after the 1.4.10 release workflow completes.)_
