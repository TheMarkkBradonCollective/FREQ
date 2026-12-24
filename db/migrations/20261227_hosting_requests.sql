-- Hosting approval: ask once, staff review, only approved accounts may host.
create table if not exists hosting_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  requested_at timestamptz not null default now(),
  reviewed_by uuid references profiles(id) on delete set null,
  reviewed_at timestamptz,
  note text
);
create index if not exists hosting_requests_status_idx on hosting_requests(status, requested_at);

-- Existing station owners stay approved. The owner account and owner email are auto-approved.
insert into hosting_requests (user_id, status, requested_at, reviewed_at, note)
select p.id, 'approved', now(), now(), 'Automatic approval'
from profiles p
where lower(p.email) = 'markkisstickz96@gmail.com'
   or p.has_station = true
   or exists (select 1 from stations s where s.owner_id = p.id)
   or exists (select 1 from staff_members m where m.user_id = p.id and m.role = 'founder')
on conflict (user_id) do update set
  status = 'approved',
  reviewed_at = coalesce(hosting_requests.reviewed_at, now()),
  note = coalesce(hosting_requests.note, 'Automatic approval')
where hosting_requests.status <> 'approved';
