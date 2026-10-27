# FREQ backend: Google Sheets + Vercel API routes

The database is one Google Sheet. The website, FREQ Listener and FREQ Studio never touch the Sheet directly:
they call serverless routes in [`/api`](../api) on Vercel, which read and write the Sheet with a Google
**service account**. All keys live only in Vercel environment variables.

## Setup

1. Create a Google Sheet. Copy its ID from the URL (`/spreadsheets/d/<SHEET_ID>/edit`).
2. In Google Cloud: create a project, enable the **Google Sheets API**, create a **service account**, and add a JSON key.
3. Share the Sheet with the service account's email as **Editor**.
4. In Vercel → Project → Settings → Environment Variables, set:

   | Name | Value |
   | --- | --- |
   | `GOOGLE_SERVICE_ACCOUNT_EMAIL` | `client_email` from the JSON key |
   | `GOOGLE_PRIVATE_KEY` | `private_key` from the JSON key (keep the `\n` escapes) |
   | `SHEET_ID` | the Sheet ID |
   | `JWT_SECRET` | random string, 32+ chars (`openssl rand -base64 48`) |
   | `CORS_ORIGIN` *(optional)* | limit API callers to one origin; default `*` |

   For the Android listener and Studio builds (not the website), also set `VITE_FREQ_API_BASE` to the
   deployed URL (e.g. `https://your-app.vercel.app`) at build time.
5. Create the tabs and headers: `node scripts/setup-sheet.mjs` with the three Google
   env vars set (or add the tabs by hand using the layout below).
6. Redeploy. Sign up on the site, then make yourself founder by adding a row to **StaffMembers**:
   `user_id` = your id from **Users**, `role` = `founder`, `title` = `Founder`.

## Tab and column layout

Row 1 is the header, in exactly this order. The source of truth is [`api/_lib/schema.js`](../api/_lib/schema.js).
Booleans are `TRUE`/`FALSE`, times are ISO-8601 UTC.

| Tab | Columns (A → …) |
| --- | --- |
| **Users** | `id`, `email`, `password_hash`, `created_at` |
| **Profiles** | `id`, `email`, `display_name`, `handle`, `has_station`, `station_name`, `created_at` |
| **StreamSettings** | `user_id`, `mount`, `bitrate_kbps`, `public_listen_url`, `stream_key`, `icecast_host`, `icecast_port` |
| **Billing** | `user_id`, `plan_id` (`free`/`creator`/`pro`), `plan_label`, `status` (`active`/`past_due`/`canceled`/`trialing`), `renews_at`, `payment_method_last4` |
| **StaffMembers** | `user_id`, `role` (`support`/`moderator`/`admin`/`manager`/`director`/`founder`), `title`, `assigned_at`, `assigned_by`, `notes` |
| **Stations** | `id`, `owner_id`, `name`, `host_name`, `genre`, `description`, `is_live`, `listeners`, `current_track`, `listen_url`, `updated_at` |

## API routes

| Route | Auth | What it does |
| --- | --- | --- |
| `POST /api/auth/signup` | – | Creates Users + Profiles + StreamSettings + Billing rows, returns `{ token, user }` |
| `POST /api/auth/signin` | – | Checks password, returns `{ token, user }` |
| `GET /api/account` | session | Current user |
| `PATCH /api/account` | session | Update `profile`, `stream`, `billing` |
| `GET /api/stations` | – | Live stations |
| `POST /api/stations` | session | Upsert your own station |
| `GET/POST/DELETE /api/staff` | session + staff rank | Roster, assign, revoke, `?handle=` lookup (same rank rules as before) |

## Auth model and tradeoffs

- Passwords are hashed with **scrypt** (random salt) in `Users.password_hash`. Sessions are **HS256 JWTs**
  signed with `JWT_SECRET`, valid 30 days, kept in the client's localStorage and sent as `Authorization: Bearer`.
- **Not provided** compared with Supabase Auth: email confirmation, password-reset email, OAuth, server-side
  session revocation (sign-out only drops the token; rotate `JWT_SECRET` to log everyone out), and rate limiting
  on sign-in. Add an email provider and a rate limiter before a public launch.
- Anyone with edit access to the Sheet can read stream keys and edit roles — share it only with the service
  account and the founder.
- Sheets has no transactions or unique constraints: two simultaneous sign-ups with the same email could both
  succeed. Fine for a small beta; move to a real database before scale. Google's Sheets API quota is about
  60 requests/minute per user; `/api/stations` is cached for 5s at the edge to help.
