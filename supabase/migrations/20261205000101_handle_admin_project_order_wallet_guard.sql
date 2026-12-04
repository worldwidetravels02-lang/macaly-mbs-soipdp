create or replace function public.block_project_orders_when_wallet_negative()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid;
  v_balance numeric(20,2);
begin
  if new.plan_code <> 'project_order' then
    return new;
  end if;

  if (select private.is_admin()) then
    v_user_id := new.user_id;
  else
    v_user_id := (select auth.uid());
  end if;

  if v_user_id is null then
    raise exception 'Sign in required' using errcode = '42501';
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
   where user_id = v_user_id
     and currency = 'OMR';

  if v_balance < 0 then
    raise exception 'Your wallet balance is negative. Add funds to clear the negative balance before ordering the next property.';
  end if;

  return new;
end;
$function$;

revoke execute on function public.block_project_orders_when_wallet_negative() from public, anon, authenticated;
