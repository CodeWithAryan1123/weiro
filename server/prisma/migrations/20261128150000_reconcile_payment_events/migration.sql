BEGIN;

CREATE TYPE "OrderInventoryStatus" AS ENUM ('UNTRACKED', 'RESERVED', 'RELEASED', 'CONSUMED');
ALTER TABLE "Order" ADD COLUMN "inventoryStatus" "OrderInventoryStatus" NOT NULL DEFAULT 'UNTRACKED';

WITH item_history AS (
  SELECT item."orderId", item.quantity,
    COALESCE(SUM(-movement.quantity::bigint) FILTER (WHERE movement.reason = 'ORDER_RESERVED'), 0) AS reserved,
    COALESCE(SUM(movement.quantity::bigint) FILTER (WHERE movement.reason IN ('ORDER_CANCELLED', 'PAYMENT_RELEASED')), 0) AS released,
    COALESCE(SUM(-movement.quantity::bigint) FILTER (WHERE movement.reason = 'PAYMENT_CAPTURED'), 0) AS consumed
  FROM "OrderItem" AS item
  LEFT JOIN "Inventory" AS stock ON stock."variantId" = item."variantId"
  LEFT JOIN "InventoryMovement" AS movement ON movement."inventoryId" = stock.id AND movement.reference = item."orderId"
  GROUP BY item.id
), order_history AS (
  SELECT "orderId", CASE
    WHEN bool_and(reserved = quantity AND consumed = quantity AND released = 0) THEN 'CONSUMED'
    WHEN bool_and(reserved = quantity AND released = quantity AND consumed = 0) THEN 'RELEASED'
    WHEN bool_and(reserved = quantity AND consumed = 0 AND released = 0) THEN 'RESERVED'
    ELSE 'UNTRACKED'
  END AS status
  FROM item_history
  GROUP BY "orderId"
)
UPDATE "Order" AS orders
SET "inventoryStatus" = order_history.status::"OrderInventoryStatus"
FROM order_history
WHERE orders.id = order_history."orderId";

-- An incomplete historical ledger cannot establish which order owns a shared hold.
WITH disputed_variants AS (
  SELECT item."variantId"
  FROM "OrderItem" AS item
  JOIN "Order" AS orders ON orders.id = item."orderId"
  LEFT JOIN "Inventory" AS stock ON stock."variantId" = item."variantId"
  WHERE orders."inventoryStatus" = 'RESERVED'
  GROUP BY item."variantId", stock.reserved
  HAVING SUM(item.quantity) > COALESCE(stock.reserved, 0)
)
UPDATE "Order" AS orders
SET "inventoryStatus" = 'UNTRACKED'
WHERE orders."inventoryStatus" = 'RESERVED'
  AND EXISTS (
    SELECT 1 FROM "OrderItem" AS item
    JOIN disputed_variants AS disputed ON disputed."variantId" = item."variantId"
    WHERE item."orderId" = orders.id
  );

CREATE TABLE "PaymentAttempt" (
  "id" TEXT NOT NULL,
  "paymentId" TEXT NOT NULL REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "razorpayPaymentId" TEXT NOT NULL,
  "status" "PaymentStatus" NOT NULL,
  "amountCents" INTEGER NOT NULL,
  "currency" TEXT NOT NULL,
  "reviewReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PaymentAttempt_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PaymentAttempt_razorpayPaymentId_key" ON "PaymentAttempt"("razorpayPaymentId");
CREATE INDEX "PaymentAttempt_paymentId_status_idx" ON "PaymentAttempt"("paymentId", "status");

ALTER TABLE "PaymentWebhookEvent" ADD COLUMN "payload" TEXT,
  ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "nextAttemptAt" TIMESTAMP(3);
CREATE INDEX "PaymentWebhookEvent_status_nextAttemptAt_idx" ON "PaymentWebhookEvent"("status", "nextAttemptAt");

COMMIT;
