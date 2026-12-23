-- Listening history used by charts, recently played and station/DJ/profile stats.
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
