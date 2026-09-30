## FREQ Listener 0.1.7

The app opens the listener that is already inside the APK.

0.1.5 and 0.1.6 still showed **FREQ could not load** and a link (`https://appassets.androidplatform.net/freq-web/index.html`). That address is not a website. The loader stripped `/freq-web/` and looked for `assets/index.html`. The files live at `assets/freq-web/`, so WebView fell through to the network and failed.

Install `FREQ-Listener-0.1.7.apk` over 0.1.6. You do not paste a link to use the app. A Studio WiFi address in settings is optional.
