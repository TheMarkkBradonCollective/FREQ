-- FREQ 1.4.10: remote co-host control, station chat and audit log.
-- Safe to run on an existing database; every statement is idempotent.

create table if not exists station_cohosts (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references stations(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  role text not null check (role in ('cohost', 'producer')),
  invite_id uuid,
  invited_by uuid,
  display_name text not null default '',
  handle text not null default '',
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (station_id, user_id)
);
create index if not exists station_cohosts_station_idx on station_cohosts(station_id);
create index if not exists station_cohosts_user_idx on station_cohosts(user_id);

create table if not exists station_cohost_invites (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references stations(id) on delete cascade,
  token_hash text not null unique,
  role text not null check (role in ('cohost', 'producer')),
  target text not null default '',
  target_user_id uuid,
  max_uses integer not null default 1,
  use_count integer not null default 0,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index if not exists station_cohost_invites_station_idx on station_cohost_invites(station_id, created_at desc);

create table if not exists station_cohost_commands (
  seq bigserial primary key,
  id uuid not null default gen_random_uuid(),
  station_id uuid not null references stations(id) on delete cascade,
  actor_user_id uuid,
  member_id uuid,
  actor_name text not null default '',
  actor_role text not null,
  kind text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  delivered_at timestamptz,
  applied_at timestamptz,
  result jsonb,
  error text
);
create index if not exists station_cohost_commands_pending_idx on station_cohost_commands(station_id, applied_at, seq);

create table if not exists station_cohost_state (
  station_id uuid primary key references stations(id) on delete cascade,
  state jsonb not null default '{}'::jsonb,
  revision bigint not null default 0,
  driver jsonb,
  studio_online_at timestamptz,
  studio_window_closed boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists station_cohost_actions (
  id bigserial primary key,
  station_id uuid not null references stations(id) on delete cascade,
  actor_user_id uuid,
  actor_name text not null default '',
  actor_role text not null default '',
  action text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists station_cohost_actions_station_idx on station_cohost_actions(station_id, created_at desc);

create table if not exists station_chat_messages (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references stations(id) on delete cascade,
  user_id uuid,
  author_key text not null default '',
  author_name text not null default '',
  body text not null,
  kind text not null default 'listener',
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid,
  deleted_by_name text
);
create index if not exists station_chat_messages_station_idx on station_chat_messages(station_id, created_at desc);

create table if not exists station_chat_blocks (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references stations(id) on delete cascade,
  user_key text not null,
  display_name text not null default '',
  kind text not null default 'block',
  created_at timestamptz not null default now(),
  unique (station_id, user_key)
);

create table if not exists station_rate_limits (
  key text primary key,
  window_start timestamptz not null default now(),
  count integer not null default 0
);
