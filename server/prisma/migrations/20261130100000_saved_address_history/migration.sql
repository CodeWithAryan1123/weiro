BEGIN;
ALTER TABLE "Address" ADD COLUMN "archivedAt" timestamp(3);
WITH ranked AS (
  SELECT id, row_number() OVER (
    PARTITION BY "userId" ORDER BY "isDefault" DESC, "updatedAt" DESC, id
  ) AS position FROM "Address"
)
UPDATE "Address" a SET "isDefault" = (r.position = 1)
FROM ranked r WHERE a.id = r.id AND a."isDefault" <> (r.position = 1);
CREATE UNIQUE INDEX "Address_one_active_default" ON "Address" ("userId")
  WHERE "isDefault" AND "archivedAt" IS NULL;

ALTER TABLE "Order" ADD COLUMN "shippingSnapshot" jsonb NOT NULL DEFAULT '{}';
CREATE FUNCTION shipping_snapshot(a "Address") RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object('firstName', a."firstName", 'lastName', a."lastName",
    'line1', a.line1, 'line2', a.line2, 'city', a.city, 'state', a.state,
    'postalCode', a."postalCode", 'country', a.country, 'phone', a.phone)
$$;
UPDATE "Order" o SET "shippingSnapshot" = shipping_snapshot(a)
FROM "Address" a WHERE o."shippingAddressId" = a.id;
CREATE FUNCTION preserve_order_shipping() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT shipping_snapshot(a) INTO STRICT NEW."shippingSnapshot" FROM "Address" a
      WHERE a.id = NEW."shippingAddressId" AND a."userId" = NEW."userId" AND a."archivedAt" IS NULL FOR SHARE;
  ELSIF NEW."shippingSnapshot" IS DISTINCT FROM OLD."shippingSnapshot"
     OR NEW."shippingAddressId" IS DISTINCT FROM OLD."shippingAddressId" THEN
    RAISE EXCEPTION 'Order shipping details are immutable';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "Order_preserve_shipping" BEFORE INSERT OR UPDATE OF "shippingSnapshot", "shippingAddressId"
  ON "Order" FOR EACH ROW EXECUTE FUNCTION preserve_order_shipping();
COMMIT;
