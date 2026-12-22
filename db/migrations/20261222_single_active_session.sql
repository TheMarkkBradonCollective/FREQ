-- Single active session / single device login.
-- Adds the sessions table (with revoked_at + revoked_reason), then keeps only the
-- newest active session per account by revoking older extras.

create table if not exists sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

alter table sessions add column if not exists revoked_at timestamptz;
alter table sessions add column if not exists revoked_reason text;

create index if not exists sessions_user_active_idx
  on sessions(user_id, created_at desc)
  where revoked_at is null;

-- Migrate old extra sessions: keep only the newest active row per account.
with ranked as (
  select id, row_number() over (partition by user_id order by created_at desc, id desc) as rn
  from sessions
  where revoked_at is null
)
update sessions s
set revoked_at = now(),
    revoked_reason = 'migrated_extra_session'
from ranked r
where s.id = r.id
  and r.rn > 1;
