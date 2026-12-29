-- FREQ schema for Neon Postgres (ported from supabase/complete-schema.sql).
-- Supabase Auth is replaced by the `users` table (PBKDF2 password hashes) + JWTs signed in the Worker.
-- Row level security / RPCs are replaced by checks in functions/api/[[path]].ts.
create extension if not exists pgcrypto;

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text not null,
  created_at timestamptz not null default now()
);

create table if not exists sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  revoked_reason text
);
create index if not exists sessions_user_active_idx on sessions(user_id, created_at desc) where revoked_at is null;

create table if not exists profiles (
  id uuid primary key references users(id) on delete cascade,
  email text not null,
  display_name text not null,
  handle text not null unique,
  has_station boolean not null default false,
  station_name text,
  active_channel_id uuid,
  created_at timestamptz not null default now()
);

create table if not exists stream_settings (
  user_id uuid primary key references profiles(id) on delete cascade,
  mount text not null,
  bitrate_kbps integer not null default 192,
  public_listen_url text not null,
  stream_key text not null,
  icecast_host text not null default 'ingest.freq.radio',
  icecast_port integer not null default 8000
);

create table if not exists billing (
  user_id uuid primary key references profiles(id) on delete cascade,
  plan_id text not null default 'free' check (plan_id in ('free','creator','pro')),
  plan_label text not null default 'Free Listener',
  status text not null default 'active' check (status in ('active','past_due','canceled','trialing')),
  renews_at timestamptz,
  payment_method_last4 text
);

do $$ begin
  create type staff_role as enum ('support','moderator','admin','manager','director','founder');
exception when duplicate_object then null; end $$;

create table if not exists staff_members (
  user_id uuid primary key references profiles(id) on delete cascade,
  role staff_role not null,
  title text,
  assigned_at timestamptz not null default now(),
  assigned_by uuid references profiles(id),
  notes text
);
create index if not exists staff_members_role_idx on staff_members(role);

create table if not exists stations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references profiles(id) on delete cascade,
  name text not null,
  host_name text not null default '',
  genre text not null default '',
  description text not null default '',
  is_live boolean not null default false,
  listeners integer not null default 0,
  current_track text,
  listen_url text,
  show_title text,
  show_description text,
  artwork_url text,
  relay_key text,
  channel_slot integer not null default 1,
  live_breakdown jsonb,
  updated_at timestamptz not null default now()
);
create index if not exists stations_live_idx on stations(is_live, listeners desc);
create index if not exists stations_owner_idx on stations(owner_id, channel_slot);
create index if not exists stations_relay_key_idx on stations(relay_key);

create table if not exists station_ratings (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references stations(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (station_id, user_id)
);
create index if not exists station_ratings_station_idx on station_ratings(station_id);

create table if not exists station_follows (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references stations(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (station_id, user_id)
);
create index if not exists station_follows_station_idx on station_follows(station_id);

create table if not exists station_plays (
  id uuid primary key default gen_random_uuid(),
  station_id uuid references stations(id) on delete set null,
  station_name text not null default '',
  host_name text not null default '',
  track_title text not null,
  listener_key text not null default 'anonymous',
  played_at timestamptz not null default now()
);
create index if not exists station_plays_played_at_idx on station_plays(played_at desc);
create index if not exists station_plays_station_idx on station_plays(station_id, played_at desc);
create index if not exists station_plays_track_idx on station_plays(lower(track_title));

-- FREQ 1.4.10: remote co-host control, station chat and audit log (db/migrations/20261225_cohost_control.sql).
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

-- Song requests: per-channel switch and listener requests for the host.
alter table stations add column if not exists song_requests_enabled boolean not null default false;

create table if not exists station_song_requests (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references stations(id) on delete cascade,
  user_id uuid,
  requester_name text not null default '',
  track_id text not null,
  track_title text not null default '',
  track_artist text not null default '',
  status text not null default 'pending' check (status in ('pending', 'accepted', 'dismissed')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid
);
create index if not exists station_song_requests_station_idx on station_song_requests(station_id, created_at desc);
create index if not exists station_song_requests_pending_idx on station_song_requests(station_id, status, created_at desc);

-- Song request votes: one row per person per request, value +1 (up) or -1 (down).
create table if not exists station_song_request_votes (
  request_id uuid not null references station_song_requests(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  value smallint not null check (value in (-1, 1)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (request_id, user_id)
);
create index if not exists station_song_request_votes_user_idx on station_song_request_votes(user_id);

-- Channel team: account invites, roles, per-session deck positions and host history.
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

create table if not exists hosting_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  requested_at timestamptz not null default now(),
  reviewed_by uuid references profiles(id) on delete set null,
  reviewed_at timestamptz,
  note text
);
create index if not exists hosting_requests_status_idx on hosting_requests(status, requested_at);

create table if not exists studio_sessions (
  user_id uuid primary key references profiles(id) on delete cascade,
  library jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- List L12 / O14: row level security on every table. The API connects as the Neon
-- table owner (which bypasses RLS) and checks row ownership in functions/api.
-- No permissive policies exist, so any other database role is denied by default.
-- Full migration: db/migrations/20261229_enable_rls.sql
alter table if exists users enable row level security;
alter table if exists sessions enable row level security;
alter table if exists profiles enable row level security;
alter table if exists stream_settings enable row level security;
alter table if exists billing enable row level security;
alter table if exists staff_members enable row level security;
alter table if exists stations enable row level security;
alter table if exists station_ratings enable row level security;
alter table if exists station_follows enable row level security;
alter table if exists station_plays enable row level security;
alter table if exists station_cohosts enable row level security;
alter table if exists station_cohost_invites enable row level security;
alter table if exists station_cohost_commands enable row level security;
alter table if exists station_cohost_state enable row level security;
alter table if exists station_cohost_actions enable row level security;
alter table if exists station_chat_messages enable row level security;
alter table if exists station_chat_blocks enable row level security;
alter table if exists station_rate_limits enable row level security;
alter table if exists station_song_requests enable row level security;
alter table if exists station_song_request_votes enable row level security;
alter table if exists channel_team_members enable row level security;
alter table if exists channel_team_invites enable row level security;
alter table if exists channel_live_sessions enable row level security;
alter table if exists channel_host_history enable row level security;
alter table if exists hosting_requests enable row level security;
alter table if exists studio_sessions enable row level security;

-- R3: faster real-play charts and live catalog reads.
create index if not exists station_plays_charts_idx on station_plays(played_at desc, station_name, track_title) where track_title <> '';
create index if not exists stations_live_recent_idx on stations(updated_at desc) where is_live = true;
