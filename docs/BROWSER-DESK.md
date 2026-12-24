# FREQ Studio for Chromebook

FREQ Studio for Chromebook is the installable, browser-based DJ and host app. It runs the whole show at `/desk` in Chrome on ChromeOS: two decks, mixer, local music library, USB MIDI controller support, Go Live, co-hosts, channel team and the host song request board.

**The Windows exe is the full FREQ Studio. The Chromebook app is the browser-based DJ and host app.** Both sign in to the same FREQ account, use the same channels and can go live to the same relay. The normal website stays listener-first; hosting tools live in this app on `/desk` and in the Windows Studio.

## What a Chromebook needs

- **ChromeOS with Chrome.** Web MIDI and background analysis need Chrome, Edge or another browser with Web MIDI.
- **A folder of music** on the device, or a USB stick / SD card with your tracks. Files stay on the device.
- **A USB DJ controller is optional.** Mouse, keyboard and touch work without one. Pioneer DDJ-RB and DDJ-1000 are mapped out of the box; other controllers can be bound in MIDI Learn.
- **Internet** for Go Live, co-hosts and the first visit. After that the desk shell, offline page and saved music library work offline.
- No keys, no paste-the-URL setup. One path: open the library, import, wait for the analysis line to finish, load a deck.

## Install the Chromebook app

1. Open <https://freq.themarkkbrandoncollective.workers.dev/desk> in Chrome.
2. Press the small **Install FREQ Studio for Chromebook** button on the desk page, or open the Chrome menu (three dots) and choose **Install app** (or **Cast, save and share → Install page as app**, or the install icon in the address bar).
3. Confirm. The app opens in its own window with no address bar and lands on the desk. It gets its own shelf / dock icon and uses the black and faded-green FREQ look.

The Install button hides when FREQ Studio is already installed (standalone window) or when the browser cannot install it. The web manifest uses `display: standalone`, starts at `./desk`, and scopes the app to `./desk`, with standard and maskable 192 px and 512 px icons.

## Offline and reconnecting

After the first visit, the service worker caches the app shell, the hashed build assets and a friendly offline page. With no internet:

- The installed app still opens on the desk.
- The desk shows a clear offline label: local mixing works and Go Live waits for the network.
- You can import or load local files from the saved library and prepare a set.
- Any page that cannot be loaded falls back to the offline page, which reconnects automatically when the network returns (or press **Try again now**).
- **Go Live** stays disabled until the network is back. Existing shows can still be stopped.

Music you import lives in IndexedDB in that browser and also works offline. If a browser blocks IndexedDB, the desk shows a plain line; the library then works for the session only and decks mixing from disk still work.

## Import music

1. Open `/desk` and find **Music Library**.
2. Press **Import folder** (Chrome shows a folder picker), **Import files**, or drop a folder or audio files on the drop area. If folder picking is blocked, **Import files** is the fallback.
3. A progress line reads **Reading N of M files…** then **Analysing N of M · track name…**. Small files are analysed first.
4. When a track shows its BPM and key, press **Load A** or **Load B**. The waveform draws from the stored peaks, with a beat grid from the BPM and first beat. Sync and tempo use the analysed BPM.

Search, sort, **Remove** and **Clear library** sit in the same panel. Re-importing the same file is instant because analysis is cached by file hash. Removing a track keeps its hash cache.

## Connect a controller

1. Plug the controller in by USB.
2. Press **Connect controller**. Chrome asks for MIDI permission once and remembers it.
3. The strip shows the connected controller and profile name, a green activity dot and the last action.
4. For a controller without a profile, open **MIDI Learn**, click a control on screen and press or move it on the controller. Bindings save in this browser; Export and Import move them between browsers.

Lights are sent where the profile has a light map. Controllers without a light map show a plain line saying lights are skipped.

## Go Live

1. Sign in to FREQ on the site in the same browser (same origin as `/desk`).
2. Open `/desk`. In the **Go Live** panel, pick one of your channels (up to three: `handle`, `handle_2`, `handle_3`).
3. With a network connection, press **Go Live**. The status line reads **Connecting…**, then **Live for N listeners**. The desk audio is encoded to MP3 in a background worker and sent to the FREQ relay in small chunks.
4. The station catalog is updated with the channel, current track, artwork and listener count. **Open station page** shows how listeners see it.
5. Press **Stop show** to end cleanly: the relay closes listeners, the station goes off air and the status line reads **Stopped. Off air.**

If the browser cannot broadcast (no Web Audio capture, a non-HTTPS page, or no encoder worker), the panel shows one plain line saying what still works; decks, library and mixing keep working. Keep the `/desk` window open and awake while the show is on air. Closing the tab stops the show cleanly.

## How a co-host joins

1. On `/desk`, signed in and with a channel selected, open **Co-hosts & invite links**.
2. Pick the role — **Co-host** controls decks, tempo, mix, FX, Go Live and chat moderation; **Producer** reads the desk and posts in chat only. Choose the account (FREQ username or email) if you want to lock the invite to it. Expiry is 24 hours by default and **Single use** is on. Press the button to create the link.
3. Send the link to the co-host. They open it in any browser or phone, sign in with their own FREQ account, and the co-host console opens. No Windows install is needed for the co-host.
4. The console can load tracks from the desk library onto Deck A or B, play, pause, cue, change tempo, move FX, faders and crossfader, and press Go Live / Off Air. The desk publishes its state about every second, so changes appear live in the console.
5. Press **Revoke** on a co-host or **Revoke link** on an unused invite at any time. Revoking stops the co-host's next request at once. Invite links are stored only as hashes, expire, work once by default and can be revoked before first use.

The desk window must stay open to execute co-host commands — it is the bridge between the console and the browser audio.

## What does not work in a browser

- **Separate headphones / booth output.** The Chromebook app has one main output. PFL and headphone mix/level are state and controller lights only.
- **Mic input on the broadcast.** The Chromebook broadcast sends the desk mix (decks, EQ, filter, fader, crossfader, FX and master), not a microphone.
- **Background operation.** Closing the window or putting the Chromebook fully to sleep stops the show. The Windows Studio exe keeps running in the tray for co-hosts; the Chromebook app does not.
- **Icecast / custom server output.** Go Live uses the FREQ relay only.
- **Safari and browsers without Web MIDI or IndexedDB.** The desk shows plain lines for MIDI, the library or Go Live depending on what that browser supports. Playback, library import and mixing still work where Web Audio works.
- **Real-time scratch feel, full key-shift engine and separate device routing.** The Chromebook app keeps these simple in the browser.
