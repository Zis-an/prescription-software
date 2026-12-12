-- AlterTable
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "specialty" TEXT DEFAULT 'general';

-- CreateTable
CREATE TABLE IF NOT EXISTS "doctor_medicine_prefs" (
    "id" TEXT NOT NULL,
    "doctor_id" TEXT NOT NULL,
    "discipline" TEXT NOT NULL DEFAULT 'general',
    "favorites" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "recent" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "last_used" JSONB,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "doctor_medicine_prefs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "doctor_medicine_prefs_doctor_id_discipline_key" ON "doctor_medicine_prefs"("doctor_id", "discipline");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "doctor_medicine_prefs_doctor_id_idx" ON "doctor_medicine_prefs"("doctor_id");

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'doctor_medicine_prefs_doctor_id_fkey'
  ) THEN
    ALTER TABLE "doctor_medicine_prefs"
      ADD CONSTRAINT "doctor_medicine_prefs_doctor_id_fkey"
      FOREIGN KEY ("doctor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
