## FREQ 0.1.4

Full platform release: **Android app**, **FREQ Host**, **FREQ DJ Studio**, **FREQ Video Studio**, and **FREQ Production** at the same version.

### Highlights

- **Host show control:** On-air title and scrolling subtitle (news ticker on video). Calls, polls, set list, and a games placeholder on the host desk.
- **Extended host setup:** Before go live, choose each team (DJ, Video, Production) in the host app or let them join from their own app. Station name, description, genre, crew credits, and what listeners see (about, chat, schedule, library, requests, set list, voice line, poll) publish to the WiFi station card.
- **Production stream mix:** Faders for DJ (records + DJ mics), video (picture audio + video mics), and master while a production desk is linked.
- **Microphones:** Host/co-host, DJ, video (scene sources), and production desks can connect mics; production rides individual levels and host/co-host/production group masters.
- **Moderation:** Host tab to mute, suspend, kick, or ban viewers and delete comments (local demo data until live chat ships).
- **Desk link:** DJ, Video, and Production join the host over localhost (or LAN); production can drive the stream mix remotely.
- **Listener app:** Station description and crew from the host; listener tabs and live-show sections respect host visibility toggles.

### Downloads (v0.1.4)

| File | |
| --- | --- |
| `FREQ-0.1.4.apk` | Android app |
| `FREQ-Host-0.1.4-Setup.exe` / `-Portable.exe` | FREQ Host |
| `FREQ-DJ-Studio-0.1.4-Setup.exe` / `-Portable.exe` | FREQ DJ Studio |
| `FREQ-Video-Studio-0.1.4-Setup.exe` / `-Portable.exe` | FREQ Video Studio |
| `FREQ-Production-0.1.4-Setup.exe` / `-Portable.exe` | FREQ Production |

Windows installers are built on GitHub Actions (**Release all (full platform)**). If this release page only shows the APK, run that workflow on `main` with `release_tag=v0.1.4`, `version=0.1.4`, and `android_version_code=11` (see [RELEASE-PROCESS.md](./RELEASE-PROCESS.md)).

See [RELEASE-PROCESS.md](./RELEASE-PROCESS.md) for the next release.
