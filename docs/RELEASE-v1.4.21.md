# FREQ 1.4.21 — Android launch fix (bundle entry at /freq-web/index.html)

FREQ 1.4.21 fixes the 1.4.20 APK that opened on a black/green **OFF THE AIR 404** page on launch. The root cause was the bundle entry URL `https://appassets.androidplatform.net/freq-web/index.html`: the web entry only knew `/` and `/index.html`, so `/freq-web/index.html` rendered the 404 page. Its “Back to FREQ” link was `href="/"`, which resolved to `https://appassets.androidplatform.net/`; the bundle server only served `/freq-web/` paths, so WebView tried a real DNS lookup and showed `ERR_NAME_NOT_RESOLVED`.

## Web entry and route rules

- `shared/appRoute.ts` centralizes the route choice. Any path under `/freq-web/` (including `/freq-web/index.html`) and any path ending in `/index.html` is a known app route and renders the listener app Home, not the 404 page.
- `/desk` renders the Chromebook Studio desk only when the app is not the bundled listener. The bundled listener never renders DeskPage.
- “Back to FREQ” uses `route.homeHref`: `/freq-web/index.html` inside the APK and `/` on the website. There is no bare `href="/"` left in the entry.
- The APK listener build sets `VITE_FREQ_CLIENT=listener` and pins `<base href="/freq-web/" />` in the built `index.html`, so relative bundle assets resolve under `/freq-web/`.

## Android bundle serving and navigation

- `BundledWeb` serves `/freq-web/index.html` for `/`, `/index.html`, `/freq-web`, `/freq-web/`, any extensionless `/freq-web/*` app route, and any missing `/freq-web/*` file (SPA fallback). It also maps root-relative `/assets/*` and `/icons/*` into the bundle. Traversal paths are rejected.
- Internal navigation stays inside the bundle. Appassets `/` and `/index.html` (and unknown root paths) are normalized to `https://appassets.androidplatform.net/freq-web/index.html`.
- Every other host opens in the phone browser as an absolute https URL, never inside the WebView. This includes GitHub downloads and `freq.themarkkbrandoncollective.workers.dev`.
- A `/desk` or `/freq-web/desk` link that resolves to the reserved appassets host is rewritten to the real Chromebook Studio page `https://freq.themarkkbrandoncollective.workers.dev/desk` and opened in the browser.
- Native Settings download buttons check that the URL is absolute https before opening the browser.
- No listener/host features changed; the listener-only rules, Hosting section and black/faded-green look stay as in 1.4.20.

## Tests and build

- Shared tests: **208 pass** (`node --test shared/*.test.ts`), including new `shared/appRoute.test.ts` (boots `/freq-web/index.html` as listener Home, Back to FREQ served path, `/desk` behavior, absolute https links) and updated QA sweep assertions.
- Android unit tests: **49 pass** (`./gradlew testDebugUnitTest`), including updated `BundledWebTest` (SPA fallback, root/entry serving, traversal rejection, APK `index.html`/bundle route checks), `ListenerShellRulesTest` (external browser, `/desk` link rewrite, internal bundle targets, absolute https downloads) and existing Hosting/no-host-control tests.
- Desktop tests: **159 pass** (`node --test desktop/tests/*.test.ts`). Desktop TypeScript check, desktop build and root build pass.
- Release workflow builds FREQ Studio Setup exe + Portable exe and the signed Android APK (version 1.4.21, versionCode 38) from `main`.

## Still needs a real phone

No Android phone is attached to this build machine. On a real Samsung phone, check: app opens straight to the listener Home (no 404, no Chromium error page), tabs/charts/history/following/search work, station page and Now Playing work, Hosting request/status and both download buttons open the browser, and a `/desk` link opens the Chromebook Studio page in the browser. Also check back navigation and deep links from notifications. The Windows Setup and Portable exe files are built but not installed here.
