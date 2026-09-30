# Supabase schema

## New database

Run **one** script in the Supabase SQL Editor:

**[`complete-schema.sql`](./complete-schema.sql)**

That creates the full FREQ website schema:

- `profiles`, `stream_settings`, `billing`
- `staff_members` and staff RPCs
- Row level security and the sign-up trigger on `auth.users`

Then configure Auth URLs and env vars as described in [docs/SUPABASE.md](../docs/SUPABASE.md).
