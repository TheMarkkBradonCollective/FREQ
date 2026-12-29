# Ship a full platform release

Every release uses **one version number** for everything. **1.3.3** is the current release (Android `versionCode` **18**). **1.0.0** was the first. When you cut a release, rebuild and publish the affected artifacts — the FREQ Listener APK and **FREQ Studio** (Setup + Portable). The workflow keeps a single current public release and deletes older published releases.

## Before the first run

1. **Settings → Actions → General** → Actions allowed, workflow permissions **Read and write**.
2. **Variable** `FREQ_API_BASE` = the Cloudflare Pages origin the website is served from. The APK bakes this in; without it the listener build fails on purpose instead of shipping an APK with no catalog or sign-in.
3. **Secrets** for APK signing (rotated in 1.3.3 — the old keystore was published in this repo and is no longer used):

   | Secret | Value |
   | --- | --- |
   | `FREQ_ANDROID_KEYSTORE_BASE64` | `base64 -w0 release-keystore.jks` |
   | `FREQ_ANDROID_KEYSTORE_PASSWORD` | keystore password |
   | `FREQ_ANDROID_KEY_ALIAS` | `freq-listener` |
   | `FREQ_ANDROID_KEY_PASSWORD` | key password |

   Keep a backup of the keystore outside the repo. Losing it means another
   signing-identity migration and a reinstall for every user.

## Run **Release all (full platform)**

Start it from **Actions → Release all (full platform)**, or push a tag such as `v1.2.0`. A tag uses that version, titles the release `FREQ {version}`, commits the version bump on `main`, and increases Android `versionCode` by 1 when `versionName` is still the previous version.

| Input | Example |
| --- | --- |
| `release_tag` | `v1.2.0` |
| `version` | `1.2.0` |
| `android_version_code` | `14` (must increase every release) |
| `bump_versions_on_main` | `true` |
| `release_title` | (optional) defaults to `FREQ 1.2.0` |

The workflow bumps `desktop/package.json` and Android `versionName` to the same semver, builds the Listener APK, FREQ Studio (Setup and Portable) and the Chromebook app package (`scripts/package-chromebook.sh`), replaces `releases/` on `main`, and uploads that set to the GitHub Release. Notes link to `docs/RELEASE-v{version}.md`.

### Artifact names

| File |
| --- |
| `FREQ-ANDROID-{version}.apk` (+ `.sha256`) |
| `FREQ-Studio-{version}-Setup.exe` / `-Portable.exe` |
| `FREQ-Chromebook-{version}.zip` (+ `.sha256`) — built Chromebook app shell |

The GitHub Release notes carry the APK's SHA-256. Verify a download with
`sha256sum FREQ-ANDROID-{version}.apk`.

## Bump versions locally

```bash
chmod +x scripts/bump-versions.sh scripts/release-apk-filename.sh
./scripts/bump-versions.sh 1.2.0 14
```

## Local full build

```bash
VITE_FREQ_API_BASE=https://<your-freq-site> ./scripts/sync-android-web-assets.sh
cd android && ./gradlew assembleRelease
cd ../desktop && npm run dist:win
cp ../android/app/build/outputs/apk/release/app-release.apk "../releases/$(../scripts/release-apk-filename.sh)"
sha256sum "../releases/FREQ-ANDROID-"*.apk
```
