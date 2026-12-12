-- CreateTable
CREATE TABLE "sync_conflict_cases" (
    "id" TEXT NOT NULL,
    "source_audit_id" TEXT,
    "op_id" TEXT,
    "entity_type" TEXT,
    "entity_id" TEXT,
    "conflict_kind" TEXT NOT NULL,
    "reason" TEXT,
    "status" TEXT NOT NULL DEFAULT 'open',
    "admin_note" TEXT,
    "resolved_by_id" TEXT,
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sync_conflict_cases_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sync_conflict_cases_status_created_at_idx" ON "sync_conflict_cases"("status", "created_at");

-- CreateIndex
CREATE INDEX "sync_conflict_cases_entity_type_entity_id_idx" ON "sync_conflict_cases"("entity_type", "entity_id");

-- AddForeignKey
ALTER TABLE "sync_conflict_cases" ADD CONSTRAINT "sync_conflict_cases_resolved_by_id_fkey" FOREIGN KEY ("resolved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
