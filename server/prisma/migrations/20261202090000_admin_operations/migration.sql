CREATE TABLE "StoreImage" ("id" TEXT PRIMARY KEY, "content" BYTEA NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
ALTER TABLE "User" ADD COLUMN "adminReadAt" TIMESTAMP(3);
ALTER TABLE "AdminAuditLog" ALTER COLUMN "adminId" DROP NOT NULL;
CREATE FUNCTION audit_role_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "AdminAuditLog" (id, action, "entityType", "entityId", "previousValue", "newValue")
  VALUES (gen_random_uuid()::text, 'ROLE_CHANGED', 'User', NEW.id, json_build_object('role', OLD.role)::text,
    json_build_object('role', NEW.role, 'databaseActor', session_user)::text);
  RETURN NEW;
END $$;
CREATE TRIGGER audit_role_change AFTER UPDATE OF role ON "User" FOR EACH ROW WHEN (OLD.role IS DISTINCT FROM NEW.role) EXECUTE FUNCTION audit_role_change();
