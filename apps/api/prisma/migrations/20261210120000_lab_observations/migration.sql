-- Phase 2 foundation: lab / LIS observations attached to patients
CREATE TABLE IF NOT EXISTS "lab_observations" (
    "id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "code" TEXT,
    "name" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "unit" TEXT,
    "flag" TEXT,
    "observed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "notes" TEXT,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "lab_observations_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "lab_observations_patient_id_observed_at_idx"
  ON "lab_observations"("patient_id", "observed_at");

ALTER TABLE "lab_observations"
  ADD CONSTRAINT "lab_observations_patient_id_fkey"
  FOREIGN KEY ("patient_id") REFERENCES "patients"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
