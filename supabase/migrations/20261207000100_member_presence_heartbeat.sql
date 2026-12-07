create table if not exists public.member_presence (
  user_id uuid primary key references auth.users(id) on delete cascade,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.member_presence enable row level security;

drop policy if exists "Members manage own presence" on public.member_presence;
create policy "Members manage own presence"
  on public.member_presence
  for all
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "Admins read member presence" on public.member_presence;
create policy "Admins read member presence"
  on public.member_presence
  for select
  to authenticated
  using ((select private.is_admin()));

grant select, insert, update on public.member_presence to authenticated;

comment on table public.member_presence is
  'Customer heartbeat for admin live online/offline status. Online means heartbeat within the last 90 seconds.';
