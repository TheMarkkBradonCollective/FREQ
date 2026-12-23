-- Channel team: account-based members, invites, per-session deck positions and a short host history.
-- Safe to run more than once. The API also creates these tables on start when they are missing.

create table if not exists channel_team_members (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references stations(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  role text not null check (role in ('dj', 'producer', 'moderator')),
  commands_allowed boolean not null default false,
  invited_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (station_id, user_id)
);
create index if not exists channel_team_members_station_idx on channel_team_members(station_id);
create index if not exists channel_team_members_user_idx on channel_team_members(user_id);

create table if not exists channel_team_invites (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references stations(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  invited_by uuid not null references profiles(id) on delete cascade,
  role text not null check (role in ('dj', 'producer', 'moderator')),
  commands_allowed boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  responded_at timestamptz
);
create index if not exists channel_team_invites_station_idx on channel_team_invites(station_id, status, created_at desc);
create index if not exists channel_team_invites_user_idx on channel_team_invites(user_id, status, created_at desc);
create unique index if not exists channel_team_invites_pending_idx on channel_team_invites(station_id, user_id) where status = 'pending';

create table if not exists channel_live_sessions (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references stations(id) on delete cascade,
  live boolean not null default false,
  started_by uuid,
  started_at timestamptz,
  ended_at timestamptz,
  deck_a_user_id uuid,
  deck_b_user_id uuid,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create unique index if not exists channel_live_sessions_active_idx on channel_live_sessions(station_id) where ended_at is null;

create table if not exists channel_host_history (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references stations(id) on delete cascade,
  session_id uuid references channel_live_sessions(id) on delete set null,
  user_id uuid,
  display_name text not null default '',
  role text not null default '',
  deck text not null default '',
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists channel_host_history_station_idx on channel_host_history(station_id, started_at desc);
