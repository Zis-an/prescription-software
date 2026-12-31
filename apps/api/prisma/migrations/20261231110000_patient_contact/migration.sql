-- One contact person (parent, spouse, guardian…) and identity details. All optional.
ALTER TABLE "patients" ADD COLUMN "kin_name" TEXT;
ALTER TABLE "patients" ADD COLUMN "kin_relation" TEXT;
ALTER TABLE "patients" ADD COLUMN "kin_phone" TEXT;
ALTER TABLE "patients" ADD COLUMN "occupation" TEXT;
ALTER TABLE "patients" ADD COLUMN "email" TEXT;
ALTER TABLE "patients" ADD COLUMN "national_id" TEXT;
