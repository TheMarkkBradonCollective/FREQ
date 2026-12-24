-- FREQ 1.4.19: durable Studio session library per signed-in account.
-- The API also creates this table when missing; this migration keeps schema history complete.
create table if not exists studio_sessions (
  user_id uuid primary key references profiles(id) on delete cascade,
  library jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
