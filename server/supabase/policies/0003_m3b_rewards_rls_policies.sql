-- ShiftStarter — Row-Level Security policies for the M3b reward tables (ADR-015).
--
-- Same model as 0001/0002: RLS is authoritative for the DIRECT supabase-js /
-- PostgREST client path; the Express API connects as the table-owner role
-- (bypasses RLS) and enforces scoping in its services. These policies are
-- defense-in-depth. RLS was already ENABLED on all four tables in 0001 (with
-- no policies, i.e. deny-all); this file adds SELECT policies only.
--
-- No GRANT to `authenticated` is issued, so the client path stays fully denied
-- today; the policies describe who WOULD see which rows if a grant is added.
-- There are no INSERT/UPDATE/DELETE policies: every ledger write goes through
-- Express, and "RewardTransaction" is append-only.
--
-- Who may read a reward account (ADR-015):
--   - WORKER account: the worker it belongs to;
--   - ORGANIZATION account: an ACTIVE OWNER of that org (not MANAGER);
--   - super admin: everything.
-- Idempotent: safe to re-run.

alter table "RewardAccount"     enable row level security;
alter table "RewardTransaction" enable row level security;
alter table "RewardRedemption"  enable row level security;
alter table "RewardPolicy"      enable row level security;

create or replace function public.can_read_reward_account(account text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.is_super_admin() or exists (
    select 1 from "RewardAccount" a
    where a.id = account
      and (
        (a."holderType" = 'WORKER' and exists (
          select 1 from "WorkerProfile" w
          where w.id = a."workerId" and w."profileId" = auth.uid()
        ))
        or (a."holderType" = 'ORGANIZATION' and public.is_org_owner(a."organizationId"))
      )
  );
$$;

drop policy if exists reward_account_select on "RewardAccount";
create policy reward_account_select on "RewardAccount"
  for select to authenticated
  using (public.can_read_reward_account("RewardAccount".id));

drop policy if exists reward_transaction_select on "RewardTransaction";
create policy reward_transaction_select on "RewardTransaction"
  for select to authenticated
  using (public.can_read_reward_account("RewardTransaction"."accountId"));

drop policy if exists reward_redemption_select on "RewardRedemption";
create policy reward_redemption_select on "RewardRedemption"
  for select to authenticated
  using (
    public.can_read_reward_account("RewardRedemption"."accountId")
    or "RewardRedemption"."requestedById" = auth.uid()
  );

-- The platform policy (amounts, minimums) is not secret: any signed-in user may read it.
drop policy if exists reward_policy_select on "RewardPolicy";
create policy reward_policy_select on "RewardPolicy"
  for select to authenticated
  using (true);
