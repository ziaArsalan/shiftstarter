-- AlterEnum
ALTER TYPE "RegistrationStatus" ADD VALUE 'REVOKED';

-- AlterTable
ALTER TABLE "Shift" ADD COLUMN     "preferredLanguages" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "requiredSkills" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "requiredSoftware" TEXT[] DEFAULT ARRAY[]::TEXT[];
