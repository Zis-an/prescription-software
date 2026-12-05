-- Persist bilingual / clinical fields on signed prescriptions
ALTER TABLE "prescriptions" ADD COLUMN IF NOT EXISTS "chief_complaint" TEXT;
ALTER TABLE "prescriptions" ADD COLUMN IF NOT EXISTS "advice_bn" TEXT;
ALTER TABLE "prescriptions" ADD COLUMN IF NOT EXISTS "follow_up_date" TEXT;
ALTER TABLE "medication_lines" ADD COLUMN IF NOT EXISTS "instructions_bn" TEXT;
