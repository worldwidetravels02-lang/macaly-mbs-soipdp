-- Allow approved administrators to inspect customer-linked payout details in the Admin Activity panel.
-- Customer ownership policies remain unchanged.
create policy "Admins read customer bank accounts"
on public.member_bank_accounts
for select
to authenticated
using ((select private.is_admin()));
