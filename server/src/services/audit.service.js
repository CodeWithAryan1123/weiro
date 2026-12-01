function safeJson(value) {
  if (value === undefined || value === null) return null;
  return JSON.stringify(value);
}

export async function recordAdminAudit({
  adminId,
  action,
  entityType,
  entityId,
  previousValue,
  newValue,
  ipAddress,
  transaction,
}) {
  return transaction.adminAuditLog.create({
    data: {
      adminId,
      action,
      entityType,
      entityId: entityId || null,
      previousValue: safeJson(previousValue),
      newValue: safeJson(newValue),
      ipAddress: ipAddress || null,
    },
  });
}
