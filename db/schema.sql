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
