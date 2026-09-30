## FREQ Listener 0.1.4

Fixes **“App not installed”** on Android: previous `0.1.3` APK on GitHub was **unsigned**. This build is **signed** for sideload install.

### Branding
Restored **original FREQ look** on the APK: **neon green** (`#00FF41`) on **black**, not Twitch purple. In-app splash and logo match; the public website can still use the purple listener theme.

### If install still fails
1. **Uninstall** any older **FREQ Listener** (including 0.1.0 / 0.1.3) — Android blocks updates when the signing key changes.
2. Install **`FREQ-Listener-0.1.4.apk`** again.
3. Allow **Install unknown apps** for Chrome/Files if prompted.

Includes ephemeral local WiFi beta + local vs satellite channel UI from 0.1.3.
