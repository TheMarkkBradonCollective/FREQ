# Ship a full platform release

Every release uses **one version number** for everything. When you cut **0.1.4**, you rebuild and publish **all** artifacts — Android APK, FREQ Studio, and FREQ DJ Studio — even if only one part changed.

## Before the first run

1. **Settings → Actions → General** → Actions allowed, workflow permissions **Read and write**.
2. `android/app/freq-listener-beta.jks` present for APK signing.

## Run **Release all (full platform)**

| Input | Example |
| --- | --- |
| `release_tag` | `v0.1.4` |
| `version` | `0.1.4` |
| `android_version_code` | `11` (must increase every release) |
| `bump_versions_on_main` | `true` |
| `release_title` | (optional) defaults to `FREQ 0.1.4` |

The workflow bumps `desktop/package.json` and Android `versionName` to the same semver, builds APK + four Windows installers, replaces `releases/` on `main`, and uploads **five files** to the GitHub Release.

### Artifact names

| File |
| --- |
| `FREQ-{version}.apk` |
| `FREQ-Host-{version}-Setup.exe` / `-Portable.exe` |
| `FREQ-DJ-Studio-{version}-Setup.exe` / `-Portable.exe` |
| `FREQ-Video-Studio-{version}-Setup.exe` / `-Portable.exe` |
| `FREQ-Production-{version}-Setup.exe` / `-Portable.exe` |
| `FREQ-Broadcast-{version}-Setup.exe` / `-Portable.exe` |
| `FREQ-Digital-{version}-Setup.exe` / `-Portable.exe` |
| `FREQ-Show-Production-{version}-Setup.exe` / `-Portable.exe` |
| `FREQ-Moderator-{version}-Setup.exe` / `-Portable.exe` |

## Bump versions locally

```bash
chmod +x scripts/bump-versions.sh scripts/release-apk-filename.sh
./scripts/bump-versions.sh 0.1.4 11
```

## Local full build

```bash
./scripts/sync-android-web-assets.sh && cd android && ./gradlew assembleRelease
cd desktop && npm run dist:win && npm run dist:dj:win
cp android/.../app-release.apk "../releases/$(../scripts/release-apk-filename.sh)"
```
