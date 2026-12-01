BEGIN;

ALTER TABLE "Payment" ADD COLUMN "refundLedgerComplete" BOOLEAN NOT NULL DEFAULT true;
UPDATE "Payment" SET "refundLedgerComplete" = false WHERE status = 'REFUNDED';

CREATE TYPE "PaymentRefundStatus" AS ENUM ('REQUESTED', 'PENDING', 'PROCESSED', 'FAILED');
CREATE TABLE "PaymentRefund" (
  "id" TEXT PRIMARY KEY,
  "paymentId" TEXT NOT NULL REFERENCES "Payment"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "requestedById" TEXT REFERENCES "User"(id) ON DELETE SET NULL ON UPDATE CASCADE,
  "idempotencyKey" TEXT,
  "requestedAmountCents" INTEGER,
  "amountCents" INTEGER NOT NULL CHECK ("amountCents" > 0),
  "status" "PaymentRefundStatus" NOT NULL DEFAULT 'REQUESTED',
  "razorpayRefundId" TEXT,
  "nextAttemptAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "PaymentRefund_paymentId_idempotencyKey_key" ON "PaymentRefund"("paymentId", "idempotencyKey");
CREATE UNIQUE INDEX "PaymentRefund_razorpayRefundId_key" ON "PaymentRefund"("razorpayRefundId");
CREATE INDEX "PaymentRefund_paymentId_status_idx" ON "PaymentRefund"("paymentId", "status");
CREATE INDEX "PaymentRefund_status_nextAttemptAt_idx" ON "PaymentRefund"("status", "nextAttemptAt");

COMMIT;
