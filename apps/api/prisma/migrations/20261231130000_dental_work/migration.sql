-- Dental work and what the patient pays for it.
CREATE TABLE "patient_treatments" (
    "id" TEXT NOT NULL,
    "doctor_id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "teeth" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "price_bdt" INTEGER NOT NULL DEFAULT 0,
    "discount_bdt" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'planned',
    "note" TEXT,
    "done_on" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "patient_treatments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "patient_treatments_money" CHECK ("price_bdt" >= 0 AND "discount_bdt" >= 0 AND "discount_bdt" <= "price_bdt")
);
CREATE INDEX "patient_treatments_patient_id_doctor_id_idx" ON "patient_treatments"("patient_id", "doctor_id");
CREATE INDEX "patient_treatments_doctor_id_name_idx" ON "patient_treatments"("doctor_id", "name");
ALTER TABLE "patient_treatments" ADD CONSTRAINT "patient_treatments_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "patient_treatments" ADD CONSTRAINT "patient_treatments_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "treatment_payments" (
    "id" TEXT NOT NULL,
    "receipt_no" TEXT NOT NULL,
    "doctor_id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "chamber_id" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'payment',
    "amount_bdt" INTEGER NOT NULL,
    "method" TEXT NOT NULL DEFAULT 'cash',
    "note" TEXT,
    "paid_on" DATE NOT NULL,
    "balance_bdt" INTEGER NOT NULL,
    "status" "VisitFeeReceiptStatus" NOT NULL DEFAULT 'ISSUED',
    "void_reason" TEXT,
    "collected_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "treatment_payments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "treatment_payments_amount" CHECK ("amount_bdt" > 0)
);
CREATE UNIQUE INDEX "treatment_payments_receipt_no_key" ON "treatment_payments"("receipt_no");
CREATE INDEX "treatment_payments_patient_id_doctor_id_idx" ON "treatment_payments"("patient_id", "doctor_id");
CREATE INDEX "treatment_payments_doctor_id_paid_on_status_idx" ON "treatment_payments"("doctor_id", "paid_on", "status");
ALTER TABLE "treatment_payments" ADD CONSTRAINT "treatment_payments_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "treatment_payments" ADD CONSTRAINT "treatment_payments_collected_by_id_fkey" FOREIGN KEY ("collected_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "treatment_payments" ADD CONSTRAINT "treatment_payments_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "treatment_payments" ADD CONSTRAINT "treatment_payments_chamber_id_fkey" FOREIGN KEY ("chamber_id") REFERENCES "chambers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
