# FREQ staff roles

Platform staff are stored in Supabase and surfaced in the web app (Profile → **Staff console**).

## Roles (low → high)

| Role | Typical responsibilities |
| --- | --- |
| **Support** | Listener and host help, tickets, playback and access issues |
| **Moderator** | Live chat safety, timeouts, message removal, guidelines |
| **Admin** | User lookups, billing disputes, day-to-day operations |
| **Manager** | Lead support and moderation; assign roles below manager |
| **Director** | Trust & safety, product policy, senior staff |
| **Founder** | Full authority; bootstrap other roles (founder is SQL-only) |

Higher ranks inherit the permissions of lower tiers in the app (`types/staff.ts`).

## Database setup

1. Run [`supabase/migrations/20260930000000_initial_website.sql`](../supabase/migrations/20260930000000_initial_website.sql) on a new Supabase project (includes staff tables).
2. Promote your first founder in the SQL editor (replace with your auth user id from **Authentication → Users**):

```sql
insert into public.staff_members (user_id, role, title)
values ('YOUR-USER-UUID', 'founder', 'Founder')
on conflict (user_id) do update set role = excluded.role, title = excluded.title;
```

3. Sign out and back in on the website so the session loads `staff` on your profile.

## Assigning staff in the app

- **Manager** and above can open **Staff console** and assign roles **strictly below** their own rank.
- **Founder** can assign up through **director** (not another founder via the UI).
- Look up teammates by **@handle** (must already have a FREQ account).

Revokes and assignments call `staff_assign_role` / `staff_revoke_role` RPCs with server-side rank checks.

## Security notes

- The browser uses the **anon** key only; row level security limits profile reads. Admins+ can read profiles for roster display; managers use `staff_find_profile_id` to resolve handles when assigning.
- Do not put the Supabase **service role** key in the web app or Studio `.exe`.
