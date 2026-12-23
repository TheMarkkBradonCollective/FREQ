-- 1.4.8: each host/DJ account can own up to three channels, with a live
-- Studio breakdown, show ratings and followers.
-- The API also applies this lazily (ensureChannelSchema) so production works
-- before the migration is run by hand.

-- Multiple stations per owner.
alter table stations drop constraint if exists stations_owner_id_key;
alter table stations add column if not exists relay_key text;
alter table stations add column if not exists channel_slot integer not null default 1;
alter table stations add column if not exists live_breakdown jsonb;
update stations set relay_key = host_name where relay_key is null and host_name <> '';
create index if not exists stations_owner_idx on stations(owner_id, channel_slot);
create index if not exists stations_relay_key_idx on stations(relay_key);

-- The channel picked in Studio / on the site for Go Live.
alter table profiles add column if not exists active_channel_id uuid;

-- Listener ratings and follows.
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
