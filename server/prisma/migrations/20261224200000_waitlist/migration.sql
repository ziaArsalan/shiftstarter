-- CreateEnum
CREATE TYPE "WaitlistRole" AS ENUM ('PHARMACIST', 'PHARMACY_TECHNICIAN', 'PHARMACY_ASSISTANT', 'PHARMACY_INTERN', 'PHARMACY_STUDENT', 'PHARMACY_OWNER');

-- CreateTable
CREATE TABLE "WaitlistEntry" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" "WaitlistRole" NOT NULL,
    "city" TEXT,
    "emailConsent" BOOLEAN NOT NULL DEFAULT false,
    "consentText" TEXT,
    "consentAt" TIMESTAMP(3),
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WaitlistEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WaitlistEntry_email_key" ON "WaitlistEntry"("email");

-- CreateIndex
CREATE INDEX "WaitlistEntry_createdAt_idx" ON "WaitlistEntry"("createdAt");


-- Server-only table: RLS on with no policy, so only the API can read it.
ALTER TABLE "WaitlistEntry" ENABLE ROW LEVEL SECURITY;
