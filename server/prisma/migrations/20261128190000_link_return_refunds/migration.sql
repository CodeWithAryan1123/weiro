ALTER TABLE "PaymentRefund" ADD COLUMN "returnRequestId" TEXT REFERENCES "ReturnRequest"(id) ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "PaymentRefund_returnRequestId_idx" ON "PaymentRefund"("returnRequestId");
