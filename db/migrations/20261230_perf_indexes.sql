-- R3: speed up the busiest reads (charts over real plays and live catalog lookup).
create index if not exists station_plays_charts_idx
  on station_plays(played_at desc, station_name, track_title)
  where track_title <> '';

create index if not exists stations_live_recent_idx
  on stations(updated_at desc)
  where is_live = true;
