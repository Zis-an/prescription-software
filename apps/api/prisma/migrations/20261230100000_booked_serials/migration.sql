-- A booked appointment gets its queue serial when it is booked; this links the two.
ALTER TABLE "queue_items" ADD COLUMN "appointment_id" TEXT;
CREATE UNIQUE INDEX "queue_items_appointment_id_key" ON "queue_items"("appointment_id");
ALTER TABLE "queue_items" ADD CONSTRAINT "queue_items_appointment_id_fkey"
  FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
