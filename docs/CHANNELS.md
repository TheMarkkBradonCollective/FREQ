# Local channel vs Satellite channel

FREQ uses two ways to listen. They share the same **listener UI** (Twitch-style chat, live show, polls), but they differ in **where audio comes from**, **who can hear it**, and **what gets saved**.

## Local channel (WiFi)

| | |
|---|---|
| **What it is** | One producer’s station. **FREQ Producer Studio** is open in **pre-stream** or **on air**, and shares the station link. |
| **Who hears it** | Devices on the **same WiFi** (or LAN) as the host PC — not the open internet. |
| **How you connect** | Open the link from Studio’s top bar, or paste that address in **FREQ Listener → You → Listener app settings**, or **Host on your WiFi** on the watch page. |
| **Audio** | `http://<host-pc>:8787/live.mp3` (typical) served by Studio on the LAN. |
| **Live show** | Voice line, polls, requests, and set list from **`/api/live`** on that same PC — in memory while the host is live. |
| **Account** | **Not required** for listening or interactions (WiFi beta). |
| **Persistence** | **Ephemeral** — chat, polls, guest name, follow/tip test actions are **not** written to the database and **reset** when you leave, when the show goes offline, or when the host stops streaming. |
| **Station cards in the app** | **FREQ Listener (APK)** shows **live online stations** from the public site **and** an optional **local** card when connected to FREQ Host Studio on your Wi‑Fi. |
| **EXE → APK** | Studio on the host PC serves the listener UI and APIs on port **8787**; the APK reaches it over **LAN** (paste the Studio link in app settings). |

Use local channels to **test, practice, and preview Studio + Listener together** before going on the public site.

## Satellite channel (online)

| | |
|---|---|
| **What it is** | A **public station** on the FREQ **website** (Vercel) belonging to a **signed-in creator**. |
| **Who hears it** | **Anyone online** — listeners do not need to be on the host’s WiFi. |
| **How you connect** | Open the **public site** or the Listener app with default/bundled UI browsing **community stations** (not a Studio LAN URL). |
| **Audio** | **Internet stream** from the host’s **stream settings** (mount, host, keys in the FREQ database) — relayed from Studio or encoders when the host goes live to the cloud. |
| **Live show** | Same product surface, backed by **server-side** state for real shows (not the Studio WiFi-only in-memory server). |
| **Account** | **Sign-in required** to chat, follow, tip, vote, request songs, and join the voice line (listening stays public). |
| **Persistence** | **Real data** — profiles, follows, billing, station pages, and stream configuration live in the **FREQ Google Sheet** (via `/api`); chat and show behavior are for production, not throwaway beta. |

Satellite channels are how **other users on the site** discover and listen to each other’s stations worldwide.

## Quick comparison

| | Local channel | Satellite channel |
|---|---------------|-------------------|
| Network | Same WiFi / LAN | Internet |
| Host app | FREQ Host Studio (WiFi share) | FREQ Host Studio → cloud mount (when configured) |
| Listener entry | Studio link or saved LAN host | Public site / satellite browse |
| Sign-in | Optional (guest name) | Required to interact |
| Data saved | No (beta test) | Yes (production) |
| Range | Room / venue | Global |

See also [PLATFORM.md](./PLATFORM.md) for which apps load which build and what talks to Vercel.
