-- Customer tasks and property orders must not start before account activation.
-- Legacy accounts created before the account-approval rollout remain active when
-- they have no account_requests row.

create or replace function private.customer_account_is_approved(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (
      select 1 from public.account_requests ar where ar.user_id = p_user_id
    ) then exists (
      select 1 from public.account_requests ar
      where ar.user_id = p_user_id and ar.status = 'approved'
    )
    else exists (
      select 1 from auth.users au
      where au.id = p_user_id
        and au.created_at < timestamptz '2026-11-26 11:58:00+00'
    )
  end;
$$;

revoke all on function private.customer_account_is_approved(uuid) from public, anon;
grant execute on function private.customer_account_is_approved(uuid) to authenticated;

-- Keep admin-created tasks queued until the customer's account is approved.
alter table public.member_tasks
  drop constraint if exists member_tasks_status_check;
alter table public.member_tasks
  add constraint member_tasks_status_check
  check (status in ('pending', 'pending_activation', 'assigned', 'submitted', 'approved', 'rejected'));

create or replace function public.hold_member_task_until_account_approved()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'assigned'
     and not private.customer_account_is_approved(new.user_id) then
    new.status := 'pending_activation';
  elsif new.status = 'pending_activation'
        and private.customer_account_is_approved(new.user_id) then
    new.status := 'assigned';
  end if;
  return new;
end;
$$;

revoke all on function public.hold_member_task_until_account_approved() from public, anon, authenticated;
drop trigger if exists member_task_activation_guard on public.member_tasks;
create trigger member_task_activation_guard
before insert or update of status, user_id on public.member_tasks
for each row execute function public.hold_member_task_until_account_approved();

-- Pause already-assigned tasks for customers who have not been activated yet.
update public.member_tasks
set status = 'pending_activation'
where status = 'assigned'
  and not private.customer_account_is_approved(user_id);

-- Customers cannot view or submit tasks until their account is approved.
drop policy if exists "Members read own tasks" on public.member_tasks;
create policy "Members read own tasks"
on public.member_tasks for select to authenticated
using (
  (select private.is_admin())
  or (
    user_id = (select auth.uid())
    and (select private.customer_account_is_approved(user_id))
  )
);

drop policy if exists "Members submit assigned tasks" on public.member_tasks;
create policy "Members submit assigned tasks"
on public.member_tasks for update to authenticated
using (
  user_id = (select auth.uid())
  and (select private.customer_account_is_approved(user_id))
  and status in ('assigned', 'rejected')
)
with check (
  user_id = (select auth.uid())
  and (select private.customer_account_is_approved(user_id))
  and status = 'submitted'
);

-- Release queued tasks only after an administrator approves the registration.
create or replace function public.release_member_tasks_after_account_approval()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'approved' and old.status is distinct from new.status then
    update public.member_tasks
    set status = 'assigned'
    where user_id = new.user_id and status = 'pending_activation';
  end if;
  return new;
end;
$$;

revoke all on function public.release_member_tasks_after_account_approval() from public, anon, authenticated;
drop trigger if exists release_member_tasks_on_account_approval on public.account_requests;
create trigger release_member_tasks_on_account_approval
after update of status on public.account_requests
for each row execute function public.release_member_tasks_after_account_approval();

-- The property-order RPC writes investment_requests. Guard that write at the
-- database boundary as well, so a stale browser session cannot start an order.
create or replace function public.require_approved_account_for_project_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.plan_code = 'project_order'
     and not private.customer_account_is_approved(new.user_id) then
    raise exception 'Your account must be approved by an administrator before starting property tasks'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.require_approved_account_for_project_order() from public, anon, authenticated;
drop trigger if exists require_approved_account_for_project_order on public.investment_requests;
create trigger require_approved_account_for_project_order
before insert or update of user_id, plan_code on public.investment_requests
for each row execute function public.require_approved_account_for_project_order();
