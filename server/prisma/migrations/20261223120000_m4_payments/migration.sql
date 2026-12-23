-- AlterEnum
ALTER TYPE "ShiftEventType" ADD VALUE 'HOURS_CONFIRMED';
ALTER TYPE "ShiftEventType" ADD VALUE 'HOURS_QUERIED';

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "hoursConfirmBy" TIMESTAMP(3),
ADD COLUMN     "hoursConfirmedAt" TIMESTAMP(3),
ADD COLUMN     "hoursConfirmedById" UUID,
ADD COLUMN     "hoursQueriedAt" TIMESTAMP(3),
ADD COLUMN     "hoursQueryNote" TEXT,
ADD COLUMN     "hoursWaivedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "cardBrand" TEXT,
ADD COLUMN     "cardLast4" TEXT,
ADD COLUMN     "stripeCustomerId" TEXT,
ADD COLUMN     "stripePaymentMethodId" TEXT;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "attemptCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "attemptPaymentMethodId" TEXT,
ADD COLUMN     "attemptStartedAt" TIMESTAMP(3),
ADD COLUMN     "boostCents" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "disputedAt" TIMESTAMP(3),
ADD COLUMN     "failureReason" TEXT,
ADD COLUMN     "nextAttemptAt" TIMESTAMP(3),
ADD COLUMN     "payCents" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "platformFeeCents" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "refundedCents" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "reimbursementCents" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "stripeChargeId" TEXT,
ADD COLUMN     "stripeReversalId" TEXT,
ADD COLUMN     "taxCents" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "WorkerProfile" ADD COLUMN     "payoutsReady" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "stripeAccountId" TEXT;

-- CreateTable
CREATE TABLE "StripeEvent" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),
    "error" TEXT,

    CONSTRAINT "StripeEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StripeEvent_processedAt_idx" ON "StripeEvent"("processedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Organization_stripeCustomerId_key" ON "Organization"("stripeCustomerId");

-- CreateIndex
CREATE INDEX "Payment_nextAttemptAt_idx" ON "Payment"("nextAttemptAt");

-- CreateIndex
CREATE INDEX "Payment_stripePaymentIntentId_idx" ON "Payment"("stripePaymentIntentId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkerProfile_stripeAccountId_key" ON "WorkerProfile"("stripeAccountId");


-- Server-only table: RLS on with no policy, so only the API (table owner) can read it.
ALTER TABLE "StripeEvent" ENABLE ROW LEVEL SECURITY;

-- At most one live charge and one payout per booking (ADR-019): last line of
-- defence against double charging or double paying.
CREATE UNIQUE INDEX "Payment_one_live_charge_per_booking"
  ON "Payment" ("bookingId") WHERE "type" = 'CHARGE' AND "status" IN ('PENDING', 'SUCCEEDED');
CREATE UNIQUE INDEX "Payment_one_payout_per_booking"
  ON "Payment" ("bookingId") WHERE "type" = 'PAYOUT';
