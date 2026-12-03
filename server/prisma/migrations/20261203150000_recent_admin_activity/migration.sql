-- Match the dashboard's global newest-first lists, including the stable tie breaker.
CREATE INDEX "Payment_createdAt_id_idx" ON "Payment" ("createdAt" DESC, "id" ASC);
CREATE INDEX "AdminAuditLog_createdAt_id_idx" ON "AdminAuditLog" ("createdAt" DESC, "id" ASC);
