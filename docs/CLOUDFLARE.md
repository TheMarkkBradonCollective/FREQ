# FREQ on Cloudflare Pages + Neon

- **Site:** Vite build in `dist/`, served by Cloudflare Pages (SPA fallback is automatic).
- **API:** `functions/api/[[path]].ts`, a Pages Function serving `/api/*` that talks to Neon over HTTP (`@neondatabase/serverless`).
- **Database:** Neon project **FREQ**. Schema: [`db/schema.sql`](../db/schema.sql) (ported from the old Supabase schema).
- **Files:** none stored yet. When uploads are added, use an R2 bucket bound to the Pages project.

## Secrets (Cloudflare only, never in the repo)

| Name | What |
| --- | --- |
| `DATABASE_URL` | Neon connection string (pooled) |
| `JWT_SECRET` | 32+ random chars; signs session tokens |
| `CORS_ORIGIN` *(optional var)* | Restrict API callers; default `*` |

```bash
npx wrangler pages secret put DATABASE_URL --project-name freq
npx wrangler pages secret put JWT_SECRET   --project-name freq
```

## Deploy the Worker (freq.<subdomain>.workers.dev)

The static-only Worker does not run the API, so sign-up and sign-in return 404.
Use the Worker entry in `worker/index.ts`; it serves `dist/` and sends `/api/*`
to the same handler the Pages Function uses.

`wrangler.toml` at the repo root is the Worker config (`main = "worker/index.ts"`
plus static assets from `dist/`). Any automatic deploy from `main` therefore
keeps the API. Do not put a `pages_build_output_dir` config in `wrangler.toml`;
that makes the deploy static-only and brings back the `/api/*` 404s.

```bash
npx wrangler secret put DATABASE_URL
npx wrangler secret put JWT_SECRET
npm run deploy:worker
```

Or with a token in the environment: `CLOUDFLARE_API_TOKEN=... npm run deploy:worker`.

## Deploy a preview

```bash
npm ci && npm run build
npx wrangler pages deploy dist --project-name freq --branch neon-cloudflare --config wrangler.pages.toml   # preview URL, not production
```

## Android listener / Studio

The listener APK loads bundled assets, so the API origin is baked in at build time.
It must be the deployment the website is served from — the APK uses the same
accounts, session tokens and station catalog:

```bash
VITE_FREQ_API_BASE=https://<your-freq-site> ./scripts/sync-android-web-assets.sh
cd android && ./gradlew testDebugUnitTest assembleRelease
```

The sync script refuses to build without it; `FREQ_ALLOW_LOCAL_ONLY=1` produces an
explicitly local-only build (bundled UI + Studio WiFi, no sign-in or cloud
catalog). On GitHub Actions the value comes from the repository variable
`FREQ_API_BASE`. For a local `wrangler pages dev` run, use its origin, e.g.
`http://127.0.0.1:8787`, and add it to `CORS_ORIGIN` if you restrict callers.

The native player and Android Auto browser read the same `GET /api/stations`
response and cache it for offline browsing; they never carry a separate catalog.

## API

| Route | Auth | |
| --- | --- | --- |
| `GET /api/health` | – | liveness |
| `POST /api/auth/signup` / `signin` | – | returns `{ token, user }` |
| `GET` / `PATCH /api/account` | session | profile, stream, billing |
| `GET /api/stations` / `POST` | – / session | live list (merged with relay status and listener count; stale sessions expire after 60s without a Studio heartbeat) / upsert own station |
| `POST /api/stations/heartbeat` | session | keeps the signed-in station live |
| `GET/POST/DELETE /api/staff` | staff rank | roster, assign, revoke, `?handle=` lookup |
| `GET /api/relay/stream?station=<handle>` | – | live MP3 stream for listeners (HTTPS, same origin) |
| `POST /api/relay/ingest/start?station=<handle>` | session | Studio starts a show; returns a signed ingest token |
| `POST /api/relay/ingest/chunk?station=<handle>` | ingest token | Studio posts one small MP3 chunk (complete body) |
| `POST /api/relay/ingest/end?station=<handle>` | ingest token | Studio ends the show; relay closes listeners |
| `POST /api/relay/ingest?station=<handle>` | session | legacy streaming body (local dev only; Cloudflare edge buffers a long streaming POST until it ends) |
| `POST /api/relay/presence?station=<handle>` | – | player presence ping while playing (`{ id }`, or `{ id, leave: true }` on stop) with a 15s expiry |
| `GET /api/relay/status?station=<handle>` | – | listener count and live flag |
| `GET /api/station-cohosts?stationId=<id>` | owner session | co-hosts, invites, action log, driver and Studio bridge status |
| `POST /api/station-cohosts/invites` | owner session | create a Co-host/Producer invite link (24h, single use by default) |
| `POST /api/station-cohosts/invites/revoke` | owner session | revoke an unused invite link before first use |
| `POST /api/station-cohosts/members/revoke` | owner session | revoke a co-host; the scoped token stops working at once |
| `POST /api/station-cohosts/runtime` | owner session | Studio publishes live desk state and fetches pending co-host commands |
| `GET /api/cohost/invite?token=<invite>` | – | invite summary (station, role, expiry, active state) for the sign-in gate |
| `POST /api/cohost/claim` | own FREQ session | accept an invite and receive a station-scoped co-host JWT |
| `GET /api/cohost/state` | co-host token | live desk/mixer/controller snapshot, driver, chat and blocked viewers |
| `POST /api/cohost/command` | co-host token | queue deck, FX, mix or relay control (Co-host only; Producer gets 403) |
| `POST /api/cohost/chat` | co-host token | post in the station live chat |
| `POST /api/cohost/chat/moderate` | co-host token | remove a message, block or unblock a viewer (Co-host only) |
| `GET /api/station-chat?stationId=<id>` / `POST` | – / session | public station-page live chat (stored with the station) |
| `GET /api/station-driver?stationId=<id>` | – | current driver label and Studio bridge online/background state |

### Co-host control (1.4.10)

The Worker/Pages API creates the 1.4.10 tables automatically on first request; the SQL
migration is [`db/migrations/20261225_cohost_control.sql`](../db/migrations/20261225_cohost_control.sql).
Co-host tokens are station-scoped JWTs (`typ: "cohost"`, membership id, role, expiry inherited
from the invite). Every `/api/cohost/*` request re-checks the membership row, so revoking a
co-host or passing the invite expiry refuses the next request immediately. Co-host tokens
cannot call account, channel, billing or invite endpoints. Studio keeps its owner session
and publishes desk state to `POST /api/station-cohosts/runtime`; commands are ordered by a
monotonic sequence so last transport action wins and track loads are never lost.

## Live audio relay

The Worker has one Durable Object per station handle (`LIVE_RELAY`, class `LiveRelay`, see
`wrangler.toml`). Studio starts with `/api/relay/ingest/start` (account token), then posts
small complete MP3 chunks to `/api/relay/ingest/chunk` with the signed ingest token, and
finishes with `/api/relay/ingest/end`. A long single streaming POST is buffered by the
Cloudflare edge until it ends, so it cannot carry a live show on the public Worker.
Listeners GET `/api/relay/stream?station=<handle>` and get a normal chunked `audio/mpeg`
response. Each new listener gets the start of the stream (ID3 tag and first frames) first,
so the browser can decode it at once. Studio publishes that HTTPS link in the station
catalog, never a LAN link (`http://192.168.x.x:8787/live.mp3`), so the public site never
asks a listener for local network access. The relay returns 404 when no show is on air,
closes listeners when the upload stops and drops an upload that sends no audio for 10s.
Each player pings `/api/relay/presence` while it is actually playing (every 5s, 15s expiry,
and a leave message on pause or close). The relay counts those players plus raw stream
connections that carry no player id. `GET /api/relay/status` and `GET /api/stations` read
the same count and live flag, so an ended or crashed show clears at once. Deploy with
`npm run deploy:worker` (needs a Cloudflare API token) or through Cloudflare Workers
Builds on `main`.

## FREQ Studio for Chromebook (installable app on `/desk`)

`/desk` is the installable, browser-based FREQ Studio DJ and host app for Chromebook. It opens in its own standalone window from the web manifest and runs the whole show in Chrome with no Windows install. It uses the same Worker calls Studio uses: `/api/stations` (channel, title, artwork, live flag), `/api/relay/ingest/start|chunk|end` (the same MP3 chunk protocol as Studio), `/api/relay/status`, `/api/stations/heartbeat`, `/api/relay/show`, `/api/channels`, `/api/station-driver` and `/api/cohost/*`. No new Worker secret is needed; the browser uses the host's normal FREQ session token.

- Audio capture is Web Audio only (the desk mix), encoded to MP3 in a module Worker with a pure-JS encoder, then posted as ~8 KB chunks. The page needs HTTPS (or localhost) and must stay open while on air; closing it sends `/api/relay/ingest/end` and marks the station off air.
- The desk also publishes `/api/station-cohosts/runtime` every ~1.2 s while signed in with a selected channel, so the existing browser co-host console works against the Chromebook app without Windows Studio. One additive command kind, `deck.tempo` (`{ deck, percent }`, −16…+16), is accepted by the shared validator and applied by the Chromebook app; desktop Studio ignores kinds it does not handle.
- `docs/BROWSER-DESK.md` covers the Chromebook setup, install, import, controller, Go Live and co-host flow. Deploy is unchanged: Workers Builds on `main` or `CLOUDFLARE_API_TOKEN=... npm run deploy:worker`.

## Auth tradeoffs (replaces Supabase Auth)

Passwords are PBKDF2-SHA256 (100k iterations, the Workers maximum) with a random salt, stored in `users`. Sessions are 30-day HS256 JWTs. Not included yet: email confirmation, password-reset email, OAuth, sign-in rate limiting, and server-side session revocation (rotate `JWT_SECRET` to sign everyone out).

First founder: sign up, then in Neon run
`insert into staff_members (user_id, role, title) select id, 'founder', 'Founder' from profiles where email = 'you@example.com';`
