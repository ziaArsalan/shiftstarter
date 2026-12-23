-- CreateEnum
CREATE TYPE "ConsentChannel" AS ENUM ('SMS', 'EMAIL');

-- CreateEnum
CREATE TYPE "ConsentSource" AS ENUM ('REGISTRATION', 'SETTINGS', 'UNSUBSCRIBE_LINK', 'IMPORTED');

-- CreateTable
CREATE TABLE "ConsentRecord" (
    "id" TEXT NOT NULL,
    "profileId" UUID NOT NULL,
    "channel" "ConsentChannel" NOT NULL,
    "granted" BOOLEAN NOT NULL,
    "source" "ConsentSource" NOT NULL,
    "wordingVersion" TEXT,
    "wordingText" TEXT,
    "name" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "unsubscribeToken" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConsentRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminAuditLog" (
    "id" TEXT NOT NULL,
    "adminId" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "workerId" TEXT NOT NULL,
    "credentialId" TEXT,
    "detail" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ConsentRecord_unsubscribeToken_key" ON "ConsentRecord"("unsubscribeToken");

-- CreateIndex
CREATE INDEX "ConsentRecord_profileId_createdAt_idx" ON "ConsentRecord"("profileId", "createdAt");

-- CreateIndex
CREATE INDEX "AdminAuditLog_workerId_createdAt_idx" ON "AdminAuditLog"("workerId", "createdAt");

-- CreateIndex
CREATE INDEX "AdminAuditLog_adminId_createdAt_idx" ON "AdminAuditLog"("adminId", "createdAt");


-- Server-only tables: RLS on with no policy, so only the API can read them.
ALTER TABLE "ConsentRecord" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AdminAuditLog" ENABLE ROW LEVEL SECURITY;

-- Keep proof of consent given before this table existed. The exact v1 wording
-- is in git (Step12Mobile.tsx at 9f5e20d), so only its version is copied.
INSERT INTO "ConsentRecord" ("id", "profileId", "channel", "granted", "source", "wordingVersion", "name", "phone", "email", "createdAt")
SELECT 'imported-sms-' || w."id", w."profileId", 'SMS', true, 'IMPORTED', w."smsConsentVersion", p."fullName", p."phone", p."email", COALESCE(w."smsConsentAt", w."updatedAt")
FROM "WorkerProfile" w JOIN "Profile" p ON p."id" = w."profileId" WHERE w."smsConsent";
INSERT INTO "ConsentRecord" ("id", "profileId", "channel", "granted", "source", "wordingVersion", "name", "phone", "email", "createdAt")
SELECT 'imported-email-' || w."id", w."profileId", 'EMAIL', true, 'IMPORTED', w."emailConsentVersion", p."fullName", p."phone", p."email", COALESCE(w."emailConsentAt", w."updatedAt")
FROM "WorkerProfile" w JOIN "Profile" p ON p."id" = w."profileId" WHERE w."emailConsent";
