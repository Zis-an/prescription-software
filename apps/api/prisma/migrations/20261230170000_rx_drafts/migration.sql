-- Unfinished prescriptions, shared across one doctor's devices.
CREATE TABLE "rx_drafts" (
    "doctor_id" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "content" JSONB,
    "saved" JSONB,
    "kept" BOOLEAN NOT NULL DEFAULT false,
    "version" TEXT NOT NULL,
    "history" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "saved_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    "rev" BIGINT NOT NULL DEFAULT nextval('doctor_data_rev_seq'::regclass),

    CONSTRAINT "rx_drafts_pkey" PRIMARY KEY ("doctor_id","id")
);

CREATE INDEX "rx_drafts_doctor_id_rev_idx" ON "rx_drafts"("doctor_id", "rev");
CREATE INDEX "rx_drafts_doctor_id_patient_id_idx" ON "rx_drafts"("doctor_id", "patient_id");
CREATE INDEX "rx_drafts_patient_id_idx" ON "rx_drafts"("patient_id");
CREATE INDEX "rx_drafts_saved_at_idx" ON "rx_drafts"("saved_at");

ALTER TABLE "rx_drafts" ADD CONSTRAINT "rx_drafts_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "rx_drafts" ADD CONSTRAINT "rx_drafts_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A new revision on every insert and update, in commit order (function from 20261217090000).
CREATE TRIGGER "rx_drafts_rev" BEFORE INSERT OR UPDATE ON "rx_drafts" FOR EACH ROW EXECUTE FUNCTION "doctor_data_next_rev"();
