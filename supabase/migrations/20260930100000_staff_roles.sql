-- FREQ platform staff roles (support → founder). Run after freq_accounts migration.

create type public.staff_role as enum (
  'support',
  'moderator',
  'admin',
  'manager',
  'director',
  'founder'
);

create table if not exists public.staff_members (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  role public.staff_role not null,
  title text,
  assigned_at timestamptz not null default now(),
  assigned_by uuid references public.profiles (id),
  notes text
);

create index if not exists staff_members_role_idx on public.staff_members (role);

alter table public.staff_members enable row level security;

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

drop policy if exists "staff_select_own" on public.staff_members;
drop policy if exists "staff_select_roster" on public.staff_members;

create policy "staff_select_own" on public.staff_members
  for select using (auth.uid() = user_id);

create policy "staff_select_roster" on public.staff_members
  for select using (coalesce(public.my_staff_rank(), 0) >= public.staff_role_rank('manager'::public.staff_role));

-- Assign / revoke via RPC (service role or trusted staff only from client with checks).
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

revoke all on function public.staff_assign_role(uuid, public.staff_role, text, text) from public;
grant execute on function public.staff_assign_role(uuid, public.staff_role, text, text) to authenticated;

revoke all on function public.staff_revoke_role(uuid) from public;
grant execute on function public.staff_revoke_role(uuid) to authenticated;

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

revoke all on function public.staff_find_profile_id(text) from public;
grant execute on function public.staff_find_profile_id(text) to authenticated;

drop policy if exists "profiles_select_staff" on public.profiles;
create policy "profiles_select_staff" on public.profiles
  for select using (
    coalesce(public.my_staff_rank(), 0) >= public.staff_role_rank('admin'::public.staff_role)
  );

-- Bootstrap: set your first founder in SQL (replace UUID):
-- insert into public.staff_members (user_id, role, title)
-- values ('00000000-0000-0000-0000-000000000001', 'founder', 'Founder');
