-- List L12 / O14: row level security on every FREQ table.
-- The API connects as the Neon table owner and checks ownership of every row in
-- functions/api (channels by owner_id, song requests by station owner/moderator,
-- co-host invites by station owner, studio sessions by user_id, and so on).
-- Enabling RLS without permissive policies means any other database role is
-- denied by default: no client can read or write Neon directly.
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
