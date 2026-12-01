UPDATE "Product"
SET "isActive" = false, "updatedAt" = CURRENT_TIMESTAMP
WHERE "isActive" AND ("material" ILIKE '%recycled%' OR "silverPurity" ILIKE '%recycled%');

ALTER TABLE "Product" ADD CONSTRAINT "Product_active_material_policy"
CHECK (NOT "isActive" OR ("material" NOT ILIKE '%recycled%' AND "silverPurity" NOT ILIKE '%recycled%'));

UPDATE "Banner"
SET "isActive" = false, "updatedAt" = CURRENT_TIMESTAMP
WHERE "isActive" AND ("title" ILIKE '%recycled%' OR "subtitle" ILIKE '%recycled%');
