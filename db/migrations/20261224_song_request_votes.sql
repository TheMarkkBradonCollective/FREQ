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
