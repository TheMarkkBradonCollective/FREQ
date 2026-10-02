-- =============================================================================
-- FREQ website — complete schema (run once on a new Supabase project)
-- =============================================================================
--
-- Creates everything the public Vite site expects:
--   • profiles, stream_settings, billing (per-user account data)
--   • staff_members + staff RPCs (support → founder)
--   • Row level security for the browser anon key
--   • Trigger to provision rows when someone signs up via Supabase Auth
--
-- How to run: Supabase Dashboard → SQL Editor → paste this file → Run
--
-- After running:
--   1. Authentication → URL configuration: add Site URL + redirect URLs
--      (production Vercel URL and http://localhost:3000 for dev).
--   2. Optional: disable email confirmation for instant sign-up.
--   3. Create a user (sign up on the site or in Auth → Users), then promote
--      your founder (replace UUID from Authentication → Users):
--
--        insert into public.staff_members (user_id, role, title)
--        values ('YOUR-USER-UUID', 'founder', 'Founder');
--
-- See docs/SUPABASE.md and docs/STAFF.md.
-- =============================================================================

begin;

-- ---------------------------------------------------------------------------
-- Extensions
-- ---------------------------------------------------------------------------
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Account tables (1:1 with auth.users)
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  display_name text not null,
  handle text not null unique,
  has_station boolean not null default false,
  station_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.stream_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  mount text not null,
  bitrate_kbps integer not null default 192,
  public_listen_url text not null,
  stream_key text not null,
  icecast_host text not null default 'ingest.freq.radio',
  icecast_port integer not null default 8000
);

create table if not exists public.billing (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  plan_id text not null default 'free' check (plan_id in ('free', 'creator', 'pro')),
  plan_label text not null default 'Free Listener',
  status text not null default 'active' check (status in ('active', 'past_due', 'canceled', 'trialing')),
  renews_at timestamptz,
  payment_method_last4 text
);

-- ---------------------------------------------------------------------------
-- Staff roles (platform team)
-- ---------------------------------------------------------------------------
do $$
begin
  create type public.staff_role as enum (
    'support',
    'moderator',
    'admin',
    'manager',
    'director',
    'founder'
  );
exception
  when duplicate_object then null;
end $$;

create table if not exists public.staff_members (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  role public.staff_role not null,
  title text,
  assigned_at timestamptz not null default now(),
  assigned_by uuid references public.profiles (id),
  notes text
);

create index if not exists staff_members_role_idx on public.staff_members (role);

-- Public on-air catalog. The website reads live rows; owners write their own.
create table if not exists public.stations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references public.profiles (id) on delete cascade,
  name text not null,
  host_name text not null default '',
  genre text not null default '',
  description text not null default '',
  is_live boolean not null default false,
  listeners integer not null default 0,
  current_track text,
  listen_url text,
  updated_at timestamptz not null default now()
);

create index if not exists stations_live_idx on public.stations (is_live, listeners desc);

-- ---------------------------------------------------------------------------
-- Staff helper functions (used by RLS and RPCs)
-- ---------------------------------------------------------------------------
create or replace function public.staff_role_rank(r public.staff_role)
returns integer
language sql
immutable
as $$
  select case r
    when 'support' then 1
    when 'moderator' then 2
    when 'admin' then 3
    when 'manager' then 4
    when 'director' then 5
    when 'founder' then 6
  end;
$$;

create or replace function public.my_staff_role()
returns public.staff_role
language sql
stable
security definer
set search_path = public
as $$
  select role from public.staff_members where user_id = auth.uid();
$$;

create or replace function public.my_staff_rank()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select public.staff_role_rank(public.my_staff_role());
$$;

-- ---------------------------------------------------------------------------
-- Row level security — account tables
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.stream_settings enable row level security;
alter table public.billing enable row level security;
alter table public.staff_members enable row level security;
alter table public.stations enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
drop policy if exists "profiles_update_own" on public.profiles;
drop policy if exists "profiles_select_staff" on public.profiles;
drop policy if exists "stream_select_own" on public.stream_settings;
drop policy if exists "stream_update_own" on public.stream_settings;
drop policy if exists "billing_select_own" on public.billing;
drop policy if exists "billing_update_own" on public.billing;
drop policy if exists "staff_select_own" on public.staff_members;
drop policy if exists "staff_select_roster" on public.staff_members;

create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);

create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id);

create policy "profiles_select_staff" on public.profiles
  for select using (
    coalesce(public.my_staff_rank(), 0) >= public.staff_role_rank('admin'::public.staff_role)
  );

create policy "stream_select_own" on public.stream_settings
  for select using (auth.uid() = user_id);

create policy "stream_update_own" on public.stream_settings
  for update using (auth.uid() = user_id);

create policy "billing_select_own" on public.billing
  for select using (auth.uid() = user_id);

drop policy if exists "stations_public_read" on public.stations;
drop policy if exists "stations_owner_insert" on public.stations;
drop policy if exists "stations_owner_update" on public.stations;

create policy "stations_public_read" on public.stations
  for select using (is_live = true or auth.uid() = owner_id);

create policy "stations_owner_insert" on public.stations
  for insert with check (auth.uid() = owner_id);

create policy "stations_owner_update" on public.stations
  for update using (auth.uid() = owner_id);

create policy "billing_update_own" on public.billing
  for update using (auth.uid() = user_id);

create policy "staff_select_own" on public.staff_members
  for select using (auth.uid() = user_id);

create policy "staff_select_roster" on public.staff_members
  for select using (
    coalesce(public.my_staff_rank(), 0) >= public.staff_role_rank('manager'::public.staff_role)
  );

-- ---------------------------------------------------------------------------
-- Sign-up provisioning (profiles + stream + billing)
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  base_handle text;
  final_handle text;
  mount_path text;
begin
  base_handle := lower(regexp_replace(
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)),
    '[^a-z0-9]+',
    '_',
    'g'
  ));
  base_handle := left(trim(both '_' from base_handle), 24);
  if base_handle is null or base_handle = '' then
    base_handle := 'dj';
  end if;

  final_handle := base_handle;
  while exists (select 1 from public.profiles where handle = final_handle) loop
    final_handle := left(base_handle, 18) || '_' || substr(md5(random()::text), 1, 4);
  end loop;

  mount_path := '/live/' || final_handle || '.mp3';

  insert into public.profiles (id, email, display_name, handle)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'display_name', final_handle),
    final_handle
  );

  insert into public.stream_settings (
    user_id, mount, bitrate_kbps, public_listen_url, stream_key, icecast_host, icecast_port
  ) values (
    new.id,
    mount_path,
    192,
    'https://listen.freq.radio' || mount_path,
    'sk_' || encode(gen_random_bytes(12), 'hex'),
    'ingest.freq.radio',
    8000
  );

  insert into public.billing (user_id, plan_id, plan_label, status)
  values (new.id, 'free', 'Free Listener', 'active');

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Staff management RPCs (called from the website Staff console)
-- ---------------------------------------------------------------------------
create or replace function public.staff_assign_role(
  p_target uuid,
  p_role public.staff_role,
  p_title text default null,
  p_notes text default null
)
returns public.staff_members
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  actor_role public.staff_role;
  actor_rank integer;
  target_rank integer;
  row public.staff_members;
begin
  if actor is null then
    raise exception 'Not authenticated';
  end if;

  select role into actor_role from public.staff_members where user_id = actor;
  actor_rank := coalesce(public.staff_role_rank(actor_role), 0);
  target_rank := public.staff_role_rank(p_role);

  if actor_role is distinct from 'founder' then
    if actor_rank < public.staff_role_rank('manager'::public.staff_role) then
      raise exception 'Insufficient staff rank to assign roles';
    end if;
    if target_rank >= actor_rank then
      raise exception 'Cannot assign a role equal to or above your own';
    end if;
  else
    if p_role = 'founder'::public.staff_role then
      raise exception 'Assign founder in SQL only';
    end if;
  end if;

  if not exists (select 1 from public.profiles where id = p_target) then
    raise exception 'Target user has no profile';
  end if;

  insert into public.staff_members (user_id, role, title, assigned_by, notes)
  values (p_target, p_role, p_title, actor, p_notes)
  on conflict (user_id) do update
    set role = excluded.role,
        title = coalesce(excluded.title, staff_members.title),
        assigned_by = actor,
        assigned_at = now(),
        notes = coalesce(excluded.notes, staff_members.notes)
  returning * into row;

  return row;
end;
$$;

create or replace function public.staff_revoke_role(p_target uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  actor_role public.staff_role;
  actor_rank integer;
  target_role public.staff_role;
  target_rank integer;
begin
  if actor is null then
    raise exception 'Not authenticated';
  end if;

  select role into target_role from public.staff_members where user_id = p_target;
  if target_role is null then
    return;
  end if;
  target_rank := public.staff_role_rank(target_role);

  select role into actor_role from public.staff_members where user_id = actor;
  actor_rank := coalesce(public.staff_role_rank(actor_role), 0);

  if actor_role is distinct from 'founder' then
    if actor_rank < public.staff_role_rank('manager'::public.staff_role) then
      raise exception 'Insufficient staff rank to revoke roles';
    end if;
    if target_rank >= actor_rank then
      raise exception 'Cannot revoke a role equal to or above your own';
    end if;
  end if;

  delete from public.staff_members where user_id = p_target;
end;
$$;

create or replace function public.staff_find_profile_id(p_handle text)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  normalized text;
  found uuid;
begin
  if coalesce(public.my_staff_rank(), 0) < public.staff_role_rank('manager'::public.staff_role) then
    raise exception 'Insufficient staff rank to look up users';
  end if;
  normalized := lower(trim(both '@' from coalesce(p_handle, '')));
  if normalized = '' then
    return null;
  end if;
  select id into found from public.profiles where handle = normalized;
  return found;
end;
$$;

revoke all on function public.staff_assign_role(uuid, public.staff_role, text, text) from public;
grant execute on function public.staff_assign_role(uuid, public.staff_role, text, text) to authenticated;

revoke all on function public.staff_revoke_role(uuid) from public;
grant execute on function public.staff_revoke_role(uuid) to authenticated;

revoke all on function public.staff_find_profile_id(text) from public;
grant execute on function public.staff_find_profile_id(text) to authenticated;

grant select on public.stations to anon, authenticated;
grant insert, update on public.stations to authenticated;

commit;
