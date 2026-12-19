-- History of one resource.
CREATE INDEX "audit_logs_resource_id_created_at_idx" ON "audit_logs"("resource_id", "created_at");
