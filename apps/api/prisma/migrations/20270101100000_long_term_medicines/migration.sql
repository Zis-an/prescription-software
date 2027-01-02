-- Medicines a patient takes for long, and what each visit found about them.
CREATE TABLE "long_term_medicines" (
    "id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "doctor_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "reason" TEXT,
    "tests" JSONB NOT NULL DEFAULT '[]',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "long_term_medicines_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "long_term_entries" (
    "id" TEXT NOT NULL,
    "medicine_id" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "stopped" BOOLEAN NOT NULL DEFAULT false,
    "dose" TEXT,
    "effect" TEXT,
    "side_effects" TEXT,
    "note" TEXT,
    "tests_done" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "long_term_entries_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "long_term_medicines_patient_id_idx" ON "long_term_medicines"("patient_id");
CREATE INDEX "long_term_entries_medicine_id_day_idx" ON "long_term_entries"("medicine_id", "day");
ALTER TABLE "long_term_medicines" ADD CONSTRAINT "long_term_medicines_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "long_term_medicines" ADD CONSTRAINT "long_term_medicines_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "long_term_entries" ADD CONSTRAINT "long_term_entries_medicine_id_fkey" FOREIGN KEY ("medicine_id") REFERENCES "long_term_medicines"("id") ON DELETE CASCADE ON UPDATE CASCADE;
