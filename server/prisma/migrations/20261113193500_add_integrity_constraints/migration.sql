ALTER TABLE "Product"
  ADD CONSTRAINT "Product_priceCents_positive" CHECK ("priceCents" > 0);

ALTER TABLE "OrderItem"
  ADD CONSTRAINT "OrderItem_quantity_positive" CHECK ("quantity" > 0);

ALTER TABLE "Inventory"
  ADD CONSTRAINT "Inventory_quantity_nonnegative" CHECK ("quantity" >= 0),
  ADD CONSTRAINT "Inventory_reserved_nonnegative" CHECK ("reserved" >= 0),
  ADD CONSTRAINT "Inventory_reserved_within_quantity" CHECK ("reserved" <= "quantity");

ALTER TABLE "Review"
  ADD CONSTRAINT "Review_rating_valid" CHECK ("rating" BETWEEN 1 AND 5);

ALTER TABLE "Coupon"
  ADD CONSTRAINT "Coupon_uses_nonnegative" CHECK ("uses" >= 0),
  ADD CONSTRAINT "Coupon_maxUses_positive" CHECK ("maxUses" IS NULL OR "maxUses" > 0),
  ADD CONSTRAINT "Coupon_percentage_valid" CHECK (
    "discountType" <> 'PERCENTAGE' OR ("discountValue" BETWEEN 1 AND 100)
  );

ALTER TABLE "Order"
  ADD CONSTRAINT "Order_amounts_nonnegative" CHECK (
    "subtotalCents" >= 0
    AND "discountCents" >= 0
    AND "shippingCents" >= 0
    AND "totalCents" >= 0
  );

ALTER TABLE "Payment"
  ADD CONSTRAINT "Payment_amount_positive" CHECK ("amountCents" > 0);
