# Supabase schema

## New database (recommended)

Run **one** script in the Supabase SQL Editor:

**[`migrations/20260930000000_initial_website.sql`](./migrations/20260930000000_initial_website.sql)**

That creates the full FREQ website schema:

- `profiles`, `stream_settings`, `billing`
- `staff_members` and staff RPCs
- Row level security and the sign-up trigger on `auth.users`

Then configure Auth URLs and env vars as described in [docs/SUPABASE.md](../docs/SUPABASE.md).

## Supabase CLI

If you use `supabase db push`, the same file lives under `migrations/` and applies as the initial migration.
