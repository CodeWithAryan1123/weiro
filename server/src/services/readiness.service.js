import { readdirSync } from 'node:fs';
import { prisma } from '../utils/prisma.js';

const expected = readdirSync(new URL('../../prisma/migrations/', import.meta.url), { withFileTypes: true })
  .filter((entry) => entry.isDirectory()).map((entry) => entry.name);
let pending;

async function checkSchema() {
  const rows = await prisma.$queryRaw`SELECT migration_name, finished_at FROM "_prisma_migrations" WHERE rolled_back_at IS NULL`;
  const applied = new Set(rows.filter((row) => row.finished_at).map((row) => row.migration_name));
  return expected.length > 0 && rows.every((row) => row.finished_at) && expected.every((name) => applied.has(name));
}

export async function databaseReady() {
  // Probes share one query even if the pool takes longer than the probe deadline.
  pending ??= checkSchema().catch(() => false).finally(() => { pending = null; });
  let timer;
  try {
    return await Promise.race([pending, new Promise((resolve) => { timer = setTimeout(() => resolve(false), 3000); })]);
  } finally { clearTimeout(timer); }
}
