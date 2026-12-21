-- M3a — shift negotiable terms + boost, ShiftChangeRequest, ShiftEvent,
-- Booking agreed-terms snapshot, ApplicationStatus.VOIDED (ADR-017, ADR-015).
-- Plan: plans/MILESTONE-3.md §5.1.
--
-- STATUS: AUTHORED, NOT APPLIED. Apply only to local/staging after review —
-- never to production without explicit approval. Run `npm run precheck:m3a`
-- (read-only) first.
--
-- NOT in this migration (deliberately):
--   - DROP COLUMN "Application"."proposedRate" — approved (Q-Z3) only after a
--     count shows no non-null row. That count could not be run when this file
--     was authored (DB unreachable), so the drop is deferred to a follow-up
--     migration. The column stays, unused by code.

-- ---------------------------------------------------------------------------
-- Safety guard: the new "Booking" snapshot columns are NOT NULL with no
-- default, which is only valid on an empty table. Abort before any change if
-- bookings already exist.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Booking") THEN
    RAISE EXCEPTION 'M3a aborted: "Booking" has rows; the NOT NULL snapshot columns need a backfill plan first';
  END IF;
END
$$;

-- AlterEnum
ALTER TYPE "ApplicationStatus" ADD VALUE 'VOIDED';

-- CreateEnum
CREATE TYPE "ChangeRequestDirection" AS ENUM ('WORKER_TO_OWNER', 'OWNER_TO_WORKER');

-- CreateEnum
CREATE TYPE "ChangeRequestParty" AS ENUM ('WORKER', 'ORGANIZATION');

-- CreateEnum
CREATE TYPE "ChangeRequestStatus" AS ENUM ('OPEN', 'ACCEPTED', 'DECLINED', 'COUNTERED', 'WITHDRAWN', 'VOIDED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "ShiftEventType" AS ENUM ('SHIFT_CREATED', 'SHIFT_PUBLISHED', 'SHIFT_UPDATED', 'SHIFT_CANCELLED', 'APPLIED', 'APPLICATION_WITHDRAWN', 'APPLICATION_REJECTED', 'APPLICATION_VOIDED', 'CHANGE_REQUESTED', 'CHANGE_COUNTERED', 'CHANGE_ACCEPTED', 'CHANGE_DECLINED', 'CHANGE_WITHDRAWN', 'CHANGE_VOIDED', 'CHANGE_EXPIRED', 'ASSIGNED', 'BOOKING_CANCELLED');

-- CreateEnum
CREATE TYPE "ActorKind" AS ENUM ('WORKER', 'ORG_MEMBER', 'SUPER_ADMIN', 'SYSTEM');

-- AlterTable
ALTER TABLE "Shift" ADD COLUMN     "accommodationReimbursementCents" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "assistantOnSite" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "commuteReimbursementCents" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "rewardBoostCents" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "technicianOnSite" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "accommodationReimbursementCents" INTEGER NOT NULL,
ADD COLUMN     "agreedEndAt" TIMESTAMP(3) NOT NULL,
ADD COLUMN     "agreedHourlyRate" DECIMAL(10,2) NOT NULL,
ADD COLUMN     "agreedStartAt" TIMESTAMP(3) NOT NULL,
ADD COLUMN     "assistantOnSite" BOOLEAN NOT NULL,
ADD COLUMN     "commuteReimbursementCents" INTEGER NOT NULL,
ADD COLUMN     "rewardBoostCents" INTEGER NOT NULL,
ADD COLUMN     "technicianOnSite" BOOLEAN NOT NULL;

-- CreateTable
CREATE TABLE "ShiftChangeRequest" (
    "id" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "direction" "ChangeRequestDirection" NOT NULL,
    "proposedBy" "ChangeRequestParty" NOT NULL,
    "status" "ChangeRequestStatus" NOT NULL DEFAULT 'OPEN',
    "applicationId" TEXT,
    "bookingId" TEXT,
    "workerId" TEXT NOT NULL,
    "raisedById" UUID NOT NULL,
    "respondedById" UUID,
    "respondedAt" TIMESTAMP(3),
    "responseNote" TEXT,
    "note" TEXT,
    "proposedHourlyRate" DECIMAL(10,2),
    "proposedStartAt" TIMESTAMP(3),
    "proposedEndAt" TIMESTAMP(3),
    "proposedAssistantOnSite" BOOLEAN,
    "proposedTechnicianOnSite" BOOLEAN,
    "proposedCommuteReimbursementCents" INTEGER,
    "proposedAccommodationReimbursementCents" INTEGER,
    "baselineTerms" JSONB NOT NULL,
    "parentRequestId" TEXT,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShiftChangeRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShiftEvent" (
    "id" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "type" "ShiftEventType" NOT NULL,
    "actorId" UUID,
    "actorKind" "ActorKind" NOT NULL,
    "applicationId" TEXT,
    "bookingId" TEXT,
    "changeRequestId" TEXT,
    "data" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShiftEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ShiftChangeRequest_parentRequestId_key" ON "ShiftChangeRequest"("parentRequestId");

-- CreateIndex
CREATE INDEX "ShiftChangeRequest_shiftId_status_idx" ON "ShiftChangeRequest"("shiftId", "status");

-- CreateIndex
CREATE INDEX "ShiftChangeRequest_applicationId_idx" ON "ShiftChangeRequest"("applicationId");

-- CreateIndex
CREATE INDEX "ShiftChangeRequest_bookingId_idx" ON "ShiftChangeRequest"("bookingId");

-- CreateIndex
CREATE INDEX "ShiftChangeRequest_workerId_idx" ON "ShiftChangeRequest"("workerId");

-- CreateIndex
CREATE INDEX "ShiftEvent_shiftId_createdAt_idx" ON "ShiftEvent"("shiftId", "createdAt");

-- AddForeignKey
ALTER TABLE "ShiftChangeRequest" ADD CONSTRAINT "ShiftChangeRequest_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftChangeRequest" ADD CONSTRAINT "ShiftChangeRequest_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftChangeRequest" ADD CONSTRAINT "ShiftChangeRequest_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftChangeRequest" ADD CONSTRAINT "ShiftChangeRequest_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "WorkerProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftChangeRequest" ADD CONSTRAINT "ShiftChangeRequest_raisedById_fkey" FOREIGN KEY ("raisedById") REFERENCES "Profile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftChangeRequest" ADD CONSTRAINT "ShiftChangeRequest_respondedById_fkey" FOREIGN KEY ("respondedById") REFERENCES "Profile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftChangeRequest" ADD CONSTRAINT "ShiftChangeRequest_parentRequestId_fkey" FOREIGN KEY ("parentRequestId") REFERENCES "ShiftChangeRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftEvent" ADD CONSTRAINT "ShiftEvent_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftEvent" ADD CONSTRAINT "ShiftEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "Profile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftEvent" ADD CONSTRAINT "ShiftEvent_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftEvent" ADD CONSTRAINT "ShiftEvent_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftEvent" ADD CONSTRAINT "ShiftEvent_changeRequestId_fkey" FOREIGN KEY ("changeRequestId") REFERENCES "ShiftChangeRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ===========================================================================
-- Raw SQL Prisma cannot express (documented in the schema.prisma header).
-- ===========================================================================

-- Exactly one of applicationId / bookingId, matching direction.
ALTER TABLE "ShiftChangeRequest" ADD CONSTRAINT "ShiftChangeRequest_target_matches_direction_chk" CHECK (
  ("direction" = 'WORKER_TO_OWNER' AND "applicationId" IS NOT NULL AND "bookingId" IS NULL)
  OR
  ("direction" = 'OWNER_TO_WORKER' AND "bookingId" IS NOT NULL AND "applicationId" IS NULL)
);

-- No empty requests: at least one proposed* delta is set.
ALTER TABLE "ShiftChangeRequest" ADD CONSTRAINT "ShiftChangeRequest_has_change_chk" CHECK (
  "proposedHourlyRate" IS NOT NULL
  OR "proposedStartAt" IS NOT NULL
  OR "proposedEndAt" IS NOT NULL
  OR "proposedAssistantOnSite" IS NOT NULL
  OR "proposedTechnicianOnSite" IS NOT NULL
  OR "proposedCommuteReimbursementCents" IS NOT NULL
  OR "proposedAccommodationReimbursementCents" IS NOT NULL
);

-- Proposed values obey the same basic rules as shift terms.
ALTER TABLE "ShiftChangeRequest" ADD CONSTRAINT "ShiftChangeRequest_values_chk" CHECK (
  ("proposedHourlyRate" IS NULL OR "proposedHourlyRate" > 0)
  AND ("proposedCommuteReimbursementCents" IS NULL OR "proposedCommuteReimbursementCents" >= 0)
  AND ("proposedAccommodationReimbursementCents" IS NULL OR "proposedAccommodationReimbursementCents" >= 0)
);

-- One OPEN request per application / per booking. Many applicants may each
-- hold one OPEN request on the same shift (no shift-level uniqueness).
CREATE UNIQUE INDEX "ShiftChangeRequest_one_open_per_application_key"
  ON "ShiftChangeRequest"("applicationId") WHERE "status" = 'OPEN';
CREATE UNIQUE INDEX "ShiftChangeRequest_one_open_per_booking_key"
  ON "ShiftChangeRequest"("bookingId") WHERE "status" = 'OPEN';

-- Cents columns are never negative.
ALTER TABLE "Shift" ADD CONSTRAINT "Shift_cents_nonneg_chk" CHECK (
  "commuteReimbursementCents" >= 0
  AND "accommodationReimbursementCents" >= 0
  AND "rewardBoostCents" >= 0
);
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_cents_nonneg_chk" CHECK (
  "commuteReimbursementCents" >= 0
  AND "accommodationReimbursementCents" >= 0
  AND "rewardBoostCents" >= 0
);

-- Q-Z1: slots pinned to 1. NOT VALID = enforced for new/updated rows without
-- failing on any legacy row; run `ALTER TABLE "Shift" VALIDATE CONSTRAINT
-- "Shift_slots_pinned_chk";` afterwards to confirm no legacy row violates it.
ALTER TABLE "Shift" ADD CONSTRAINT "Shift_slots_pinned_chk" CHECK ("slots" = 1) NOT VALID;

-- ===========================================================================
-- RLS for the new tables — mirrors supabase/policies/0002_m3a_rls_policies.sql
-- (keep the two in sync).
-- ===========================================================================

alter table "ShiftChangeRequest" enable row level security;
alter table "ShiftEvent"         enable row level security;

drop policy if exists change_request_select on "ShiftChangeRequest";
create policy change_request_select on "ShiftChangeRequest"
  for select to authenticated
  using (
    public.is_super_admin()
    or exists (
      select 1 from "Shift" s
      where s.id = "ShiftChangeRequest"."shiftId"
        and public.is_org_member(s."organizationId")
    )
    or exists (
      select 1 from "WorkerProfile" w
      where w.id = "ShiftChangeRequest"."workerId" and w."profileId" = auth.uid()
    )
  );

drop policy if exists shift_event_select on "ShiftEvent";
create policy shift_event_select on "ShiftEvent"
  for select to authenticated
  using (
    public.is_super_admin()
    or exists (
      select 1 from "Shift" s
      where s.id = "ShiftEvent"."shiftId"
        and public.is_org_member(s."organizationId")
    )
    or exists (
      select 1 from "Application" a
      join "WorkerProfile" w on w.id = a."workerId"
      where a.id = "ShiftEvent"."applicationId" and w."profileId" = auth.uid()
    )
    or exists (
      select 1 from "Booking" b
      join "WorkerProfile" w on w.id = b."workerId"
      where b.id = "ShiftEvent"."bookingId" and w."profileId" = auth.uid()
    )
    or exists (
      select 1 from "ShiftChangeRequest" r
      join "WorkerProfile" w on w.id = r."workerId"
      where r.id = "ShiftEvent"."changeRequestId" and w."profileId" = auth.uid()
    )
  );
