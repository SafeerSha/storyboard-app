-- CreateIndex
CREATE INDEX IF NOT EXISTS "idx_audit_logs_target_created" ON "audit_logs"("target_type", "target_id", "created_at" DESC);
