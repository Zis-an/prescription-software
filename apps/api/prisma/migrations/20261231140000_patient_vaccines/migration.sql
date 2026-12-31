-- Vaccine doses a patient had.
CREATE TABLE "patient_vaccines" (
    "id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "doctor_id" TEXT NOT NULL,
    "code" TEXT,
    "name" TEXT NOT NULL,
    "dose" INTEGER,
    "given_on" DATE,
    "brand" TEXT,
    "batch_no" TEXT,
    "place" TEXT,
    "note" TEXT,
    "next_on" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "patient_vaccines_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "patient_vaccines_patient_id_code_dose_key" ON "patient_vaccines"("patient_id", "code", "dose");
ALTER TABLE "patient_vaccines" ADD CONSTRAINT "patient_vaccines_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "patient_vaccines" ADD CONSTRAINT "patient_vaccines_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
