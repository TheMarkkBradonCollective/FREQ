# FREQ staff roles

Platform staff are stored in the **StaffMembers** tab of the FREQ Google Sheet and surfaced in the web app (Profile → **Staff console**).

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

1. Set up the Sheet and API ([SHEETS.md](SHEETS.md)) and sign up on the website.
2. Promote your first founder by adding a row to **StaffMembers**: `user_id` = your `id` from **Users**, `role` = `founder`, `title` = `Founder`, `assigned_at` = today (ISO date).

3. Sign out and back in on the website so the session loads `staff` on your profile.

## Assigning staff in the app

- **Manager** and above can open **Staff console** and assign roles **strictly below** their own rank.
- **Founder** can assign up through **director** (not another founder via the UI).
- Look up teammates by **@handle** (must already have a FREQ account).

Assignments and revokes go through `/api/staff`, which checks ranks on the server.

## Security notes

- The browser never sees Google credentials; only the `/api` functions can read the Sheet.
- Staff roster reads need a staff role; handle lookups and assignments need manager+.
- Anyone with edit access to the Sheet can change roles directly, so share it only with the service account and the founder.
