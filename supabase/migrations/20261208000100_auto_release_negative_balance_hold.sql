-- Track negative OMR wallet balances as customer-visible holds.
-- When a later posted credit fully clears the negative balance, release the
-- corresponding hold as a separate wallet credit in the same transaction.
create or replace function public.sync_negative_wallet_balance_hold()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_balance numeric(20,2);
  v_hold public.wallet_holds%rowtype;
  v_remaining numeric(20,2);
  v_release numeric(20,2);
begin
  if new.status <> 'posted' or new.currency <> 'OMR'
     or new.transaction_type = 'negative_balance_hold_release'
     or new.reference_type = 'negative_balance_hold_release' then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text || ':OMR', 0));

  select coalesce(sum(case when direction = 'credit' then amount else -amount end), 0)
    into v_balance
    from public.wallet_transactions
   where user_id = new.user_id and currency = 'OMR' and status = 'posted';

  select * into v_hold
    from public.wallet_holds
   where user_id = new.user_id
     and currency = 'OMR'
     and reason = 'Negative wallet balance'
     and status = 'active'
   order by created_at
   limit 1
   for update;

  if v_balance < 0 then
    if found then
      update public.wallet_holds
         set amount = greatest(0, -v_balance),
             released_amount = 0,
             updated_at = now()
       where id = v_hold.id;
    else
      insert into public.wallet_holds(user_id, currency, amount, released_amount, status, reason, created_by)
      values(new.user_id, 'OMR', -v_balance, 0, 'active', 'Negative wallet balance', new.user_id);
    end if;
    return new;
  end if;

  if found and v_balance >= 0 then
    v_remaining := greatest(0, v_hold.amount - v_hold.released_amount);
    if v_remaining > 0 then
      v_release := v_remaining;
      update public.wallet_holds
         set released_amount = amount,
             status = 'released',
             released_by = new.user_id,
             released_at = now(),
             updated_at = now()
       where id = v_hold.id;

      insert into public.wallet_transactions(
        user_id, transaction_type, direction, amount, currency, status,
        reference_type, reference_id, idempotency_key, description, created_by, metadata
      ) values (
        new.user_id, 'negative_balance_hold_release', 'credit', v_release, 'OMR', 'posted',
        'negative_balance_hold_release', v_hold.id,
        'negative-balance-hold-release:' || v_hold.id::text,
        'Negative balance cleared — held funds released to wallet',
        new.user_id,
        jsonb_build_object('hold_id', v_hold.id, 'released_amount', v_release)
      )
      on conflict (idempotency_key) do nothing;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists wallet_transaction_sync_negative_hold on public.wallet_transactions;
create trigger wallet_transaction_sync_negative_hold
after insert on public.wallet_transactions
for each row execute function public.sync_negative_wallet_balance_hold();

-- Backfill any existing negative OMR balances into active holds.
insert into public.wallet_holds(user_id, currency, amount, released_amount, status, reason, created_by)
select b.user_id, 'OMR', greatest(0, -b.balance), 0, 'active',
       'Negative wallet balance', b.user_id
  from public.wallet_balances b
 where b.currency = 'OMR'
   and b.balance < 0
   and not exists (
     select 1 from public.wallet_holds h
      where h.user_id = b.user_id
        and h.currency = 'OMR'
        and h.reason = 'Negative wallet balance'
        and h.status = 'active'
   );
