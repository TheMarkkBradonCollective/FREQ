# Ship a full platform release

Every release uses **one version number** for everything. **1.1.0** is the current release (Android `versionCode` **13**). **1.0.0** was the first. When you cut a release, rebuild and publish **all** artifacts — the FREQ Listener APK and every studio installer — together. The workflow keeps a single current public release and deletes older published releases.

## Before the first run

1. **Settings → Actions → General** → Actions allowed, workflow permissions **Read and write**.
2. `android/app/freq-listener-beta.jks` present for APK signing.

## Run **Release all (full platform)**

Start it from **Actions → Release all (full platform)**, or push a tag such as `v1.1.0`. A tag uses that version, titles the release `FREQ {version}`, commits the version bump on `main`, and increases Android `versionCode` by 1 when `versionName` is still the previous version.

| Input | Example |
| --- | --- |
| `release_tag` | `v1.1.0` |
| `version` | `1.1.0` |
| `android_version_code` | `13` (must increase every release) |
| `bump_versions_on_main` | `true` |
| `release_title` | (optional) defaults to `FREQ 1.1.0` |

The workflow bumps `desktop/package.json` and Android `versionName` to the same semver, builds the Listener APK and every Windows studio installer (Setup and Portable), replaces `releases/` on `main`, and uploads that set to the GitHub Release. Notes link to `docs/RELEASE-v{version}.md`.

### Artifact names

| File |
| --- |
| `FREQ-{version}.apk` |
| `FREQ-Host-Studio-{version}-Setup.exe` / `-Portable.exe` |
| `FREQ-DJ-Studio-{version}-Setup.exe` / `-Portable.exe` |
| `FREQ-Video-Studio-{version}-Setup.exe` / `-Portable.exe` |
| `FREQ-Sound-Studio-{version}-Setup.exe` / `-Portable.exe` |
| `FREQ-Broadcast-Studio-{version}-Setup.exe` / `-Portable.exe` |
| `FREQ-Digital-Studio-{version}-Setup.exe` / `-Portable.exe` |
| `FREQ-Producer-Studio-{version}-Setup.exe` / `-Portable.exe` |
| `FREQ-Moderation-Studio-{version}-Setup.exe` / `-Portable.exe` |

## Bump versions locally

```bash
chmod +x scripts/bump-versions.sh scripts/release-apk-filename.sh
./scripts/bump-versions.sh 1.1.0 13
```

## Local full build

```bash
./scripts/sync-android-web-assets.sh && cd android && ./gradlew assembleRelease
cd desktop && npm run dist:win && npm run dist:dj:win
cp android/.../app-release.apk "../releases/$(../scripts/release-apk-filename.sh)"
```
