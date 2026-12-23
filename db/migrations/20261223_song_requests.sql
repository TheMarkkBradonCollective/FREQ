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
