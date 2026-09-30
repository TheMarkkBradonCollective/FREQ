# Ship everything at once

Use **one** GitHub Actions workflow so the **APK**, **four Windows installers**, the **`releases/`** folder on `main`, and the **GitHub Release** page all update together.

## Before the first run

1. **Settings → Actions → General**
   - Actions: **Allow all actions**
   - Workflow permissions: **Read and write**
2. Confirm `android/app/freq-listener-beta.jks` is present (APK signing).

## Run a full release

1. Open **Actions → Release all (APK + Studio + DJ + GitHub Release) → Run workflow**.
2. Fill in:

| Input | Example | Notes |
| --- | --- | --- |
| `release_tag` | `v0.1.4` | Tag + GitHub Release id |
| `studio_version` | `0.1.4` | `desktop/package.json` / Studio & DJ `.exe` names |
| `listener_version` | `0.1.9` | Android `versionName` |
| `android_version_code` | `10` | Must be **greater** than the last Play/sideload build |
| `bump_versions_on_main` | `true` | Commits version files before building |
| `release_title` | (optional) | Defaults to `FREQ {studio} · Listener {listener}` |

3. Wait for **bump → build-android + build-windows → publish** (about 15–25 minutes).

### What publish does

- Copies artifacts into `releases/` on `main` and pushes
- Creates the GitHub Release (or updates it) and uploads **all** files with `--clobber`

## Local version bump only

```bash
chmod +x scripts/bump-versions.sh
./scripts/bump-versions.sh 0.1.4 0.1.9 10
```

Then commit, or let the workflow bump for you.

## If Actions are disabled

Build on your machines, then upload manually to the same tag:

```bash
./scripts/sync-android-web-assets.sh && cd android && ./gradlew assembleRelease
cd desktop && npm run dist:win && npm run dist:dj:win
```

Copy outputs into `releases/` with the standard filenames and attach them to the GitHub Release.

## Older workflows

- **Release all** replaces running **Build FREQ Listener APK**, **Build FREQ Stream (Windows)**, and **Release Windows installers** separately for shipping.
- Push-triggered build workflows can stay for CI smoke checks; they do not update GitHub Releases.
