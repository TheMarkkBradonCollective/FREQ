## FREQ Listener 0.1.5

Fixes **“FREQ could not load — There was a network error”** when opening the **built-in** listener UI (`appassets.androidplatform.net/freq-web/...`).

**Cause:** Web assets in the APK were **compressed**. `WebViewAssetLoader` must read them **uncompressed**; otherwise the WebView falls back to the network and fails.

**Also:** Settings → Save / “Use built-in listener UI” now returns you to a fresh home load.

If you still see the error after upgrading, tap **Open app settings** → **Use built-in listener UI** → reopen the app.
