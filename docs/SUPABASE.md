# Supabase + Vercel

Account, billing, and stream settings are Postgres rows. The Vite site is hosted on Vercel. The Windows app uses the same built site, so it talks to the same project when those env vars are present at build time.

## 1. Supabase

1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** and run the full schema once: [`supabase/complete-schema.sql`](../supabase/complete-schema.sql) (accounts, billing, stream settings, and staff — see [STAFF.md](./STAFF.md)).
3. In **Project Settings → API**, copy the project URL and the **publishable** key (`sb_publishable_…`). The legacy **anon** JWT still works until it is removed.
4. In **Authentication → URL configuration**, add your Vercel URL (and `http://localhost:3000` for local dev) to **Site URL** and **Redirect URLs**.
5. If you want sign-up to log in immediately, turn off **Confirm email** under Authentication → Providers → Email. With confirmation on, new users must open the email before they can sign in.

`complete-schema.sql` creates `profiles`, `stream_settings`, `billing`, and `staff_members`, turns on row level security, and provisions account rows from a trigger when someone signs up. The anon key cannot read another user’s private rows.

## 2. Vercel

1. Import this GitHub repo in [Vercel](https://vercel.com). Framework preset: **Vite**. `vercel.json` already sets the build and SPA fallback.
2. Add environment variables (Production and Preview), then redeploy. Vite reads them at **build** time:

| Name | Value |
|------|--------|
| `VITE_SUPABASE_URL` or `NEXT_PUBLIC_SUPABASE_URL` | `https://<project>.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | publishable key (`sb_publishable_…`) |
| `VITE_SUPABASE_ANON_KEY` (legacy) | anon JWT if you have not migrated keys yet |

Do not add the service role key. It must never ship in the browser or the `.exe`.

Locally, copy `.env.example` to `.env.local` with the same values.

For Vercel deploy steps and env var names, see [VERCEL.md](./VERCEL.md).

## 3. What is stored where

| Data | Where |
|------|--------|
| Email, password, session | Supabase Auth |
| Display name, handle, station | `profiles` |
| Mount, bitrate, stream key, Icecast host | `stream_settings` |
| Plan and status | `billing` |
| Staff role (support → founder) | `staff_members` |
| On-air station catalog | `stations` (public read while `is_live`) |

The Supabase client keeps the auth session in the browser so a refresh stays signed in. Profiles, billing, and stream settings are not stored there.
