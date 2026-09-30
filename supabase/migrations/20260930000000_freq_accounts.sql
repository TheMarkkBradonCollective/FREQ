-- FREQ account data. Run once in the Supabase SQL editor (or `supabase db push`).
-- The browser only uses the anon key. Row level security limits each user to their own rows.

create extension if not exists pgcrypto;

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

alter table public.profiles enable row level security;
alter table public.stream_settings enable row level security;
alter table public.billing enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
drop policy if exists "profiles_update_own" on public.profiles;
drop policy if exists "stream_select_own" on public.stream_settings;
drop policy if exists "stream_update_own" on public.stream_settings;
drop policy if exists "billing_select_own" on public.billing;
drop policy if exists "billing_update_own" on public.billing;

create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id);

create policy "stream_select_own" on public.stream_settings
  for select using (auth.uid() = user_id);
create policy "stream_update_own" on public.stream_settings
  for update using (auth.uid() = user_id);

create policy "billing_select_own" on public.billing
  for select using (auth.uid() = user_id);
create policy "billing_update_own" on public.billing
  for update using (auth.uid() = user_id);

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
