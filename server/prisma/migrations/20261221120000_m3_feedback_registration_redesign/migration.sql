-- M3 Feedback: Registration redesign (Bobby Dec 20 feedback)
-- Adds: RegistrationStatus enum, tap-first profile fields, LegalDeclaration,
-- EmailOtp, extended CredentialType, SIGNUP_BONUS reward type, PharmacyChain
-- province/category/logoAuthorized. Drops: bio, hourlyRateExpectation.

-- CreateEnum
CREATE TYPE "RegistrationStatus" AS ENUM ('STARTED', 'IN_PROGRESS', 'SUBMITTED', 'PENDING_REVIEW', 'VERIFIED', 'NEEDS_ATTENTION', 'REJECTED');

-- AlterEnum: CredentialType
ALTER TYPE "CredentialType" ADD VALUE 'ID_FRONT';
ALTER TYPE "CredentialType" ADD VALUE 'ID_BACK';
ALTER TYPE "CredentialType" ADD VALUE 'PROFILE_PHOTO';
ALTER TYPE "CredentialType" ADD VALUE 'ENROLMENT_PROOF';

-- AlterEnum: RewardTransactionType
ALTER TYPE "RewardTransactionType" ADD VALUE 'SIGNUP_BONUS';

-- AlterTable: Credential
ALTER TABLE "Credential" ADD COLUMN "rejectionReason" TEXT;

-- AlterTable: PharmacyChain
ALTER TABLE "PharmacyChain" ADD COLUMN "category" TEXT,
ADD COLUMN "logoAuthorized" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "provinces" TEXT[],
ADD COLUMN "storeCount" INTEGER;

-- AlterTable: WorkerProfile
ALTER TABLE "WorkerProfile" DROP COLUMN "bio",
DROP COLUMN "hourlyRateExpectation",
ADD COLUMN "availabilityDays" TEXT[],
ADD COLUMN "availabilityTimes" TEXT[],
ADD COLUMN "emailConsent" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "emailConsentAt" TIMESTAMP(3),
ADD COLUMN "experiencePlaces" TEXT[],
ADD COLUMN "knownSoftware" TEXT[],
ADD COLUMN "languageOther" TEXT,
ADD COLUMN "languages" TEXT[],
ADD COLUMN "licenceExpiry" TIMESTAMP(3),
ADD COLUMN "licensingBody" TEXT,
ADD COLUMN "licensingBodyProvince" TEXT,
ADD COLUMN "monthsExperience" INTEGER,
ADD COLUMN "program" TEXT,
ADD COLUMN "province" TEXT,
ADD COLUMN "referralCode" TEXT,
ADD COLUMN "registrationStatus" "RegistrationStatus" NOT NULL DEFAULT 'STARTED',
ADD COLUMN "registrationStep" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "school" TEXT,
ADD COLUMN "skills" TEXT[],
ADD COLUMN "smsConsent" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "smsConsentAt" TIMESTAMP(3),
ADD COLUMN "smsConsentVersion" TEXT,
ADD COLUMN "travelDistanceKm" INTEGER,
ADD COLUMN "workType" TEXT[],
ALTER COLUMN "country" SET DEFAULT 'CA';

-- CreateTable: LegalDeclaration
CREATE TABLE "LegalDeclaration" (
    "id" TEXT NOT NULL,
    "workerId" TEXT NOT NULL,
    "questionKey" TEXT NOT NULL,
    "questionVersion" TEXT NOT NULL,
    "questionText" TEXT NOT NULL,
    "answer" BOOLEAN NOT NULL,
    "attestedAt" TIMESTAMP(3) NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LegalDeclaration_pkey" PRIMARY KEY ("id")
);

-- CreateTable: EmailOtp
CREATE TABLE "EmailOtp" (
    "id" TEXT NOT NULL,
    "profileId" UUID NOT NULL,
    "codeHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EmailOtp_pkey" PRIMARY KEY ("id")
);

-- Backfill: set NULL arrays to empty arrays for existing WorkerProfile rows
UPDATE "WorkerProfile" SET "skills" = '{}' WHERE "skills" IS NULL;
UPDATE "WorkerProfile" SET "knownSoftware" = '{}' WHERE "knownSoftware" IS NULL;
UPDATE "WorkerProfile" SET "languages" = '{}' WHERE "languages" IS NULL;
UPDATE "WorkerProfile" SET "experiencePlaces" = '{}' WHERE "experiencePlaces" IS NULL;
UPDATE "WorkerProfile" SET "workType" = '{}' WHERE "workType" IS NULL;
UPDATE "WorkerProfile" SET "availabilityDays" = '{}' WHERE "availabilityDays" IS NULL;
UPDATE "WorkerProfile" SET "availabilityTimes" = '{}' WHERE "availabilityTimes" IS NULL;
UPDATE "PharmacyChain" SET "provinces" = '{}' WHERE "provinces" IS NULL;

-- Set NOT NULL defaults for future rows on array columns
ALTER TABLE "WorkerProfile" ALTER COLUMN "skills" SET DEFAULT '{}';
ALTER TABLE "WorkerProfile" ALTER COLUMN "knownSoftware" SET DEFAULT '{}';
ALTER TABLE "WorkerProfile" ALTER COLUMN "languages" SET DEFAULT '{}';
ALTER TABLE "WorkerProfile" ALTER COLUMN "experiencePlaces" SET DEFAULT '{}';
ALTER TABLE "WorkerProfile" ALTER COLUMN "workType" SET DEFAULT '{}';
ALTER TABLE "WorkerProfile" ALTER COLUMN "availabilityDays" SET DEFAULT '{}';
ALTER TABLE "WorkerProfile" ALTER COLUMN "availabilityTimes" SET DEFAULT '{}';

-- CreateIndex
CREATE INDEX "LegalDeclaration_workerId_idx" ON "LegalDeclaration"("workerId");
CREATE UNIQUE INDEX "LegalDeclaration_workerId_questionKey_key" ON "LegalDeclaration"("workerId", "questionKey");
CREATE INDEX "EmailOtp_profileId_idx" ON "EmailOtp"("profileId");
CREATE INDEX "WorkerProfile_registrationStatus_idx" ON "WorkerProfile"("registrationStatus");
CREATE INDEX "WorkerProfile_province_idx" ON "WorkerProfile"("province");

-- AddForeignKey
ALTER TABLE "LegalDeclaration" ADD CONSTRAINT "LegalDeclaration_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "WorkerProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EmailOtp" ADD CONSTRAINT "EmailOtp_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- BUG-14: CASL email consent version tracking
ALTER TABLE "WorkerProfile" ADD COLUMN "emailConsentVersion" TEXT;
