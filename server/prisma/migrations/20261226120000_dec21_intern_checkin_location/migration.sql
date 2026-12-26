-- Pharmacy Intern as its own role, and the location a worker shares at check-in.
-- Only adds: existing rows are unchanged. The new enum value can't be used until
-- this migration commits, so nothing here refers to it.

ALTER TYPE "WorkerRole" ADD VALUE 'PHARMACY_INTERN' BEFORE 'PHARMACY_STUDENT';

ALTER TABLE "Booking" ADD COLUMN "checkInLatitude" DOUBLE PRECISION,
ADD COLUMN "checkInLongitude" DOUBLE PRECISION,
ADD COLUMN "checkInAccuracyM" INTEGER;
