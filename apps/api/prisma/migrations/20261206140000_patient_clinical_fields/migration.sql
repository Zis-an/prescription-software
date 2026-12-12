-- Patient clinical demographics + stored chronic meds list
ALTER TABLE "patients" ADD COLUMN IF NOT EXISTS "weight_kg" DOUBLE PRECISION;
ALTER TABLE "patients" ADD COLUMN IF NOT EXISTS "height_cm" DOUBLE PRECISION;
ALTER TABLE "patients" ADD COLUMN IF NOT EXISTS "blood_group" TEXT;
ALTER TABLE "patients" ADD COLUMN IF NOT EXISTS "address" TEXT;
ALTER TABLE "patients" ADD COLUMN IF NOT EXISTS "chronic_meds" TEXT[] DEFAULT ARRAY[]::TEXT[];
