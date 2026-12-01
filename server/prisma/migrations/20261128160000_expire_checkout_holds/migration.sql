BEGIN;

ALTER TYPE "OrderStatus" ADD VALUE 'EXPIRED';
ALTER TABLE "Order" ADD COLUMN "paymentExpiresAt" TIMESTAMP(3);
CREATE INDEX "Order_status_paymentExpiresAt_idx" ON "Order"("status", "paymentExpiresAt");

-- Start the hold window at upgrade for old orders whose stock can be accounted for.
-- Older coupons lack order-level attribution and cannot be credited back safely.
UPDATE "Order" AS orders
SET "paymentExpiresAt" = CURRENT_TIMESTAMP + INTERVAL '30 minutes'
FROM "Payment" AS payment
WHERE orders.id = payment."orderId"
  AND orders.status = 'PENDING'
  AND orders."inventoryStatus" IN ('RESERVED', 'RELEASED')
  AND payment.status IN ('PENDING', 'AUTHORIZED', 'FAILED');

CREATE TYPE "CouponRedemptionStatus" AS ENUM ('HELD', 'REDEEMED', 'RELEASED');
CREATE TABLE "CouponRedemption" (
  "orderId" TEXT PRIMARY KEY REFERENCES "Order"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "couponId" TEXT NOT NULL REFERENCES "Coupon"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "status" "CouponRedemptionStatus" NOT NULL DEFAULT 'HELD'
);
CREATE INDEX "CouponRedemption_couponId_status_idx" ON "CouponRedemption"("couponId", "status");

COMMIT;
