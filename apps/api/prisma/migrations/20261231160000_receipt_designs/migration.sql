-- How a doctor's money receipts look in a chamber.
CREATE TABLE "receipt_designs" (
    "id" TEXT NOT NULL,
    "chamber_id" TEXT NOT NULL,
    "doctor_id" TEXT NOT NULL,
    "design" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "receipt_designs_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "receipt_designs_chamber_id_doctor_id_key" ON "receipt_designs"("chamber_id", "doctor_id");
ALTER TABLE "receipt_designs" ADD CONSTRAINT "receipt_designs_chamber_id_fkey" FOREIGN KEY ("chamber_id") REFERENCES "chambers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "receipt_designs" ADD CONSTRAINT "receipt_designs_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
