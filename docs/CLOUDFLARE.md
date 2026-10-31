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

## Deploy a preview

```bash
npm ci && npm run build
npx wrangler pages deploy dist --project-name freq --branch neon-cloudflare   # preview URL, not production
```

## Android listener / Studio

They load bundled assets, so they need the API URL baked in at build time:

```bash
VITE_FREQ_API_BASE=https://<preview>.freq.pages.dev ./scripts/sync-android-web-assets.sh
cd android && ./gradlew assembleDebug
```

## API

| Route | Auth | |
| --- | --- | --- |
| `GET /api/health` | – | liveness |
| `POST /api/auth/signup` / `signin` | – | returns `{ token, user }` |
| `GET` / `PATCH /api/account` | session | profile, stream, billing |
| `GET /api/stations` / `POST` | – / session | live list / upsert own station |
| `GET/POST/DELETE /api/staff` | staff rank | roster, assign, revoke, `?handle=` lookup |

## Auth tradeoffs (replaces Supabase Auth)

Passwords are PBKDF2-SHA256 (100k iterations, the Workers maximum) with a random salt, stored in `users`. Sessions are 30-day HS256 JWTs. Not included yet: email confirmation, password-reset email, OAuth, sign-in rate limiting, and server-side session revocation (rotate `JWT_SECRET` to sign everyone out).

First founder: sign up, then in Neon run
`insert into staff_members (user_id, role, title) select id, 'founder', 'Founder' from profiles where email = 'you@example.com';`
