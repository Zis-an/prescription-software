-- The result a doctor compares later ones of the same test with.
CREATE TABLE "test_baselines" (
    "id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "doctor_id" TEXT NOT NULL,
    "test" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "test_baselines_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "test_baselines_patient_id_doctor_id_test_key" ON "test_baselines"("patient_id", "doctor_id", "test");
ALTER TABLE "test_baselines" ADD CONSTRAINT "test_baselines_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "test_baselines" ADD CONSTRAINT "test_baselines_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
