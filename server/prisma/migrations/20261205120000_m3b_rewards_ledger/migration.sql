-- M3b — Shift Rewards ledger (ADR-015, plan §5.2). Contains DESTRUCTIVE steps:
--   * RewardProvider BLACKHAWK -> TANGO_MANUAL | TANGO_API (enum value removed);
--   * RewardRedemptionStatus PENDING/FULFILLED/FAILED removed (-> REQUESTED | SENT | CANCELLED);
--   * Blackhawk-only RewardRedemption columns dropped;
--   * RewardPolicy.organizationId / earnAmountCents dropped (per-org override dropped by ADR-015);
--   * RewardTransaction.bookingId @unique -> @@unique(accountId, bookingId, type).
-- Approved by Zia (Q-Z3) conditional on the reward tables holding no data. The
-- guard below re-checks that on every database this runs against and aborts the
-- whole migration if any reward row exists (local check 2026-12-04: all 0).
-- NO expiry columns anywhere — ADR-015 says do not implement expiry.

DO $$
DECLARE
  n_acc int; n_tx int; n_red int; n_pol_org int;
BEGIN
  SELECT count(*) INTO n_acc FROM "RewardAccount";
  SELECT count(*) INTO n_tx  FROM "RewardTransaction";
  SELECT count(*) INTO n_red FROM "RewardRedemption";
  SELECT count(*) INTO n_pol_org FROM "RewardPolicy" WHERE "organizationId" IS NOT NULL;
  IF n_acc > 0 OR n_tx > 0 OR n_red > 0 OR n_pol_org > 0 THEN
    RAISE EXCEPTION 'M3b aborted: reward tables are not empty (accounts=%, transactions=%, redemptions=%, org policies=%). Reshape needs a data plan first.',
      n_acc, n_tx, n_red, n_pol_org;
  END IF;
END $$;

-- CreateEnum
CREATE TYPE "RewardHolderType" AS ENUM ('WORKER', 'ORGANIZATION');

-- AlterEnum (destructive: BLACKHAWK removed)
CREATE TYPE "RewardProvider_new" AS ENUM ('TANGO_MANUAL', 'TANGO_API');
ALTER TABLE "RewardRedemption" ALTER COLUMN "provider" DROP DEFAULT;
ALTER TABLE "RewardRedemption" ALTER COLUMN "provider" TYPE "RewardProvider_new" USING ("provider"::text::"RewardProvider_new");
ALTER TYPE "RewardProvider" RENAME TO "RewardProvider_old";
ALTER TYPE "RewardProvider_new" RENAME TO "RewardProvider";
DROP TYPE "RewardProvider_old";
ALTER TABLE "RewardRedemption" ALTER COLUMN "provider" SET DEFAULT 'TANGO_MANUAL';

-- AlterEnum (destructive: PENDING / FULFILLED / FAILED removed)
CREATE TYPE "RewardRedemptionStatus_new" AS ENUM ('REQUESTED', 'SENT', 'CANCELLED');
ALTER TABLE "RewardRedemption" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "RewardRedemption" ALTER COLUMN "status" TYPE "RewardRedemptionStatus_new" USING ("status"::text::"RewardRedemptionStatus_new");
ALTER TYPE "RewardRedemptionStatus" RENAME TO "RewardRedemptionStatus_old";
ALTER TYPE "RewardRedemptionStatus_new" RENAME TO "RewardRedemptionStatus";
DROP TYPE "RewardRedemptionStatus_old";
ALTER TABLE "RewardRedemption" ALTER COLUMN "status" SET DEFAULT 'REQUESTED';

-- AlterEnum (additive). The new values are not used later in this migration.
ALTER TYPE "RewardTransactionType" ADD VALUE IF NOT EXISTS 'BOOST';
ALTER TYPE "RewardTransactionType" ADD VALUE IF NOT EXISTS 'REVERSAL';

-- DropForeignKey
ALTER TABLE "RewardPolicy" DROP CONSTRAINT "RewardPolicy_organizationId_fkey";

-- DropIndex
DROP INDEX "RewardAccount_workerId_idx";
DROP INDEX "RewardPolicy_organizationId_key";
DROP INDEX "RewardRedemption_status_idx";
DROP INDEX "RewardTransaction_accountId_idx";
DROP INDEX "RewardTransaction_bookingId_key";
DROP INDEX "RewardTransaction_type_idx";

-- Payment: ADR-015 condition (3) — set only by the signed Stripe webhook (M4) or
-- the non-production simulated settlement (M3b).
ALTER TABLE "Payment" ADD COLUMN "webhookConfirmedAt" TIMESTAMP(3);

-- RewardAccount: one account per holder (worker OR organization).
ALTER TABLE "RewardAccount" ADD COLUMN "holderType" "RewardHolderType" NOT NULL,
ADD COLUMN "organizationId" TEXT,
ALTER COLUMN "workerId" DROP NOT NULL;

-- RewardPolicy: platform-level only.
ALTER TABLE "RewardPolicy" DROP COLUMN "earnAmountCents",
DROP COLUMN "organizationId",
ADD COLUMN "ownerEarnCents" INTEGER NOT NULL DEFAULT 1000,
ADD COLUMN "ownerMinRedeemCents" INTEGER NOT NULL DEFAULT 10000,
ADD COLUMN "workerEarnCents" INTEGER NOT NULL DEFAULT 500,
ADD COLUMN "workerMinRedeemCents" INTEGER NOT NULL DEFAULT 5000;

-- RewardRedemption: reshaped into the admin pull-only queue.
ALTER TABLE "RewardRedemption" DROP COLUMN "externalCardRef",
DROP COLUMN "externalOrderId",
DROP COLUMN "failureReason",
DROP COLUMN "fulfilledAt",
DROP COLUMN "giftCardBrand",
ADD COLUMN "adminNote" TEXT,
ADD COLUMN "cancelReason" TEXT,
ADD COLUMN "externalRef" TEXT,
ADD COLUMN "processedAt" TIMESTAMP(3),
ADD COLUMN "processedById" UUID,
ADD COLUMN "requestedById" UUID NOT NULL,
ADD COLUMN "sentAt" TIMESTAMP(3),
ALTER COLUMN "requestedAt" SET NOT NULL,
ALTER COLUMN "requestedAt" SET DEFAULT CURRENT_TIMESTAMP;

-- RewardTransaction: reversal link + reason.
ALTER TABLE "RewardTransaction" ADD COLUMN "reason" TEXT,
ADD COLUMN "reversesTransactionId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "RewardAccount_organizationId_key" ON "RewardAccount"("organizationId");
CREATE INDEX "RewardRedemption_status_requestedAt_idx" ON "RewardRedemption"("status", "requestedAt");
CREATE UNIQUE INDEX "RewardTransaction_reversesTransactionId_key" ON "RewardTransaction"("reversesTransactionId");
CREATE INDEX "RewardTransaction_accountId_createdAt_idx" ON "RewardTransaction"("accountId", "createdAt");
CREATE INDEX "RewardTransaction_bookingId_idx" ON "RewardTransaction"("bookingId");
-- Idempotency key (ADR-015): one EARN / BOOST line per account per booking.
CREATE UNIQUE INDEX "RewardTransaction_accountId_bookingId_type_key" ON "RewardTransaction"("accountId", "bookingId", "type");

-- AddForeignKey
ALTER TABLE "RewardAccount" ADD CONSTRAINT "RewardAccount_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RewardTransaction" ADD CONSTRAINT "RewardTransaction_reversesTransactionId_fkey" FOREIGN KEY ("reversesTransactionId") REFERENCES "RewardTransaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "RewardRedemption" ADD CONSTRAINT "RewardRedemption_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "Profile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RewardRedemption" ADD CONSTRAINT "RewardRedemption_processedById_fkey" FOREIGN KEY ("processedById") REFERENCES "Profile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Raw-SQL constraints Prisma cannot express (documented in schema.prisma).
-- ---------------------------------------------------------------------------

-- Exactly one holder, matching holderType.
ALTER TABLE "RewardAccount" ADD CONSTRAINT "RewardAccount_holder_check" CHECK (
  ("holderType" = 'WORKER' AND "workerId" IS NOT NULL AND "organizationId" IS NULL)
  OR ("holderType" = 'ORGANIZATION' AND "organizationId" IS NOT NULL AND "workerId" IS NULL)
);

-- One OPEN (REQUESTED) redemption per account.
CREATE UNIQUE INDEX "RewardRedemption_one_open_per_account"
  ON "RewardRedemption"("accountId") WHERE "status" = 'REQUESTED';

ALTER TABLE "RewardRedemption" ADD CONSTRAINT "RewardRedemption_amount_check" CHECK ("amountCents" > 0);

ALTER TABLE "RewardPolicy" ADD CONSTRAINT "RewardPolicy_amounts_check" CHECK (
  "workerEarnCents" >= 0 AND "ownerEarnCents" >= 0
  AND "workerMinRedeemCents" >= 0 AND "ownerMinRedeemCents" >= 0
);

-- Platform policy is a singleton.
CREATE UNIQUE INDEX "RewardPolicy_singleton" ON "RewardPolicy" ((true));

-- Seed the platform policy (ADR-015 defaults) if none exists.
INSERT INTO "RewardPolicy" ("id", "workerEarnCents", "ownerEarnCents", "workerMinRedeemCents", "ownerMinRedeemCents", "currency", "active", "updatedAt")
SELECT 'platform', 500, 1000, 5000, 10000, 'cad', true, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "RewardPolicy");

-- ---------------------------------------------------------------------------
-- RLS for the reshaped reward tables — mirrors
-- supabase/policies/0003_m3b_rewards_rls_policies.sql (keep in sync).
-- ---------------------------------------------------------------------------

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
as $fn$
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
$fn$;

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

drop policy if exists reward_policy_select on "RewardPolicy";
create policy reward_policy_select on "RewardPolicy"
  for select to authenticated
  using (true);
