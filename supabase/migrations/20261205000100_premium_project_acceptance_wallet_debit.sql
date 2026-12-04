-- Customer acceptance is the only point at which a Premium Project assignment debits the wallet.
-- The wallet ledger remains the source of truth and permits a negative displayed balance.

alter table public.premium_project_assignments
  drop constraint premium_project_assignments_status_check;
alter table public.premium_project_assignments
  add constraint premium_project_assignments_status_check
  check (status = any (array['active','presented','accepted','completed','cancelled']));

alter table public.wallet_transactions
  drop constraint wallet_transactions_transaction_type_check;
alter table public.wallet_transactions
  add constraint wallet_transactions_transaction_type_check
  check (transaction_type = any (array[
    'deposit','withdrawal','investment_funding','profit','commission',
    'admin_credit','admin_debit','premium_project_debit','refund','adjustment'
  ]));

create or replace function public.accept_premium_project_assignment(p_assignment_id uuid)
returns numeric(20,2)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_assignment public.premium_project_assignments%rowtype;
  v_balance numeric(20,2);
begin
  if v_user_id is null then
    raise exception 'Sign in required' using errcode = '42501';
  end if;
  if p_assignment_id is null then
    raise exception 'A Premium Project assignment is required';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text || ':OMR', 0));

  select *
    into v_assignment
    from public.premium_project_assignments
   where id = p_assignment_id
     and user_id = v_user_id
   for update;

  if not found then
    raise exception 'This Premium Project assignment was not found for your account';
  end if;

  if v_assignment.status = 'accepted' then
    select coalesce(balance, 0)
      into v_balance
      from public.wallet_balances
     where user_id = v_user_id and currency = 'OMR';
    return coalesce(v_balance, 0);
  end if;

  if v_assignment.status not in ('active', 'presented') then
    raise exception 'This Premium Project assignment is no longer available';
  end if;

  insert into public.wallet_transactions (
    user_id, transaction_type, direction, amount, currency, status,
    reference_type, reference_id, idempotency_key, description, created_by, metadata
  ) values (
    v_user_id, 'premium_project_debit', 'debit', v_assignment.deposit_amount,
    'OMR', 'posted', 'premium_project_assignment', v_assignment.id,
    'premium-project-assignment:' || v_assignment.id::text,
    'Premium Project assignment: ' || v_assignment.project_name,
    v_user_id,
    jsonb_build_object(
      'assignment_id', v_assignment.id,
      'project_name', v_assignment.project_name,
      'level_name', v_assignment.level_name,
      'badge_number', v_assignment.badge_number,
      'position', v_assignment.position,
      'commission_percent', v_assignment.commission_percent
    )
  )
  on conflict (idempotency_key) do nothing;

  update public.premium_project_assignments
     set status = 'accepted'
   where id = v_assignment.id;

  insert into public.financial_audit_log (
    actor_id, action, entity_type, entity_id, details
  ) values (
    v_user_id, 'premium_project_assignment_accepted',
    'premium_project_assignment', v_assignment.id,
    jsonb_build_object(
      'amount', v_assignment.deposit_amount,
      'currency', 'OMR',
      'project_name', v_assignment.project_name
    )
  );

  select coalesce(balance, 0)
    into v_balance
    from public.wallet_balances
   where user_id = v_user_id and currency = 'OMR';

  return coalesce(v_balance, 0);
end;
$function$;

revoke execute on function public.accept_premium_project_assignment(uuid) from public, anon;
grant execute on function public.accept_premium_project_assignment(uuid) to authenticated;

create or replace function public.block_project_orders_when_wallet_negative()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_balance numeric(20,2);
begin
  if new.plan_code <> 'project_order' then
    return new;
  end if;

  select coalesce(sum(
    case
      when direction = 'credit' and status = 'posted' then amount
      when direction = 'debit' and status = 'posted' then -amount
      else 0
    end
  ), 0)
    into v_balance
    from public.wallet_transactions
   where user_id = new.user_id
     and currency = 'OMR';

  if v_balance < 0 then
    raise exception 'Your wallet balance is negative. Add funds to clear the negative balance before ordering the next property.';
  end if;

  return new;
end;
$function$;

drop trigger if exists block_project_orders_when_wallet_negative on public.investment_requests;
create trigger block_project_orders_when_wallet_negative
before insert on public.investment_requests
for each row execute function public.block_project_orders_when_wallet_negative();

create or replace function public.enforce_sequential_member_project_order()
returns trigger
language plpgsql
set search_path to ''
as $function$
declare
  v_target public.properties%rowtype;
  v_next_position integer;
begin
  if new.plan_code <> 'project_order' then
    return new;
  end if;

  if new.user_id is null or new.property_id is null then
    raise exception 'A project order must include a member and property';
  end if;

  select *
    into v_target
    from public.properties
   where id = new.property_id
     and status = 'published';

  if not found then
    raise exception 'This project is not currently available';
  end if;

  if v_target.project_level <> 'Junior Trial' then
    select count(distinct existing.property_id)::integer
      into v_next_position
      from public.investment_requests existing
      join public.properties ordered_property
        on ordered_property.id = existing.property_id
     where existing.user_id = new.user_id
       and existing.plan_code = 'project_order'
       and existing.status in ('pending', 'approved', 'funded')
       and ordered_property.project_level = v_target.project_level
       and ordered_property.set_number = v_target.set_number;

    v_next_position := coalesce(v_next_position, 0) + 1;

    if exists (
      select 1
        from public.premium_project_assignments assignment
       where assignment.user_id = new.user_id
         and assignment.level_name = v_target.project_level
         and assignment.badge_number = v_target.set_number
         and assignment.position = v_next_position
         and assignment.status in ('active', 'presented')
    ) then
      raise exception 'Accept the Premium Project assignment before ordering this property';
    end if;
  end if;

  if exists (
    select 1
      from public.properties prior
     where prior.status = 'published'
       and prior.project_level = v_target.project_level
       and prior.set_number = v_target.set_number
       and (
         prior.sort_order < v_target.sort_order
         or (prior.sort_order = v_target.sort_order and prior.id < v_target.id)
       )
       and not exists (
         select 1
           from public.investment_requests existing
          where existing.user_id = new.user_id
            and existing.property_id = prior.id
            and existing.plan_code = 'project_order'
            and existing.status in ('pending','approved','funded')
       )
  ) then
    raise exception 'Please complete the previous property in this progression first';
  end if;

  return new;
end;
$function$;
