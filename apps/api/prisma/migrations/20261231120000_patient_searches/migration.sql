-- Patient finder: filters a doctor saved by name.
CREATE TABLE "patient_searches" (
    "id" TEXT NOT NULL,
    "doctor_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "filter" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "patient_searches_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "patient_searches_doctor_id_name_key" ON "patient_searches"("doctor_id", "name");

ALTER TABLE "patient_searches" ADD CONSTRAINT "patient_searches_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
