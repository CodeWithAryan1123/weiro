import assert from 'node:assert/strict';
import { it } from 'node:test';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

const target = process.env.TEST_DATABASE_URL;
if (!target || !/(?:^|[_-])test(?:[_-]|$)/.test(new URL(target).pathname.slice(1))) throw new Error('Disposable database required');
process.env.DATABASE_URL = target;
const { default: app } = await import('../src/app.js');
const { prisma } = await import('../src/utils/prisma.js');

it('serves liveness independently of migrated PostgreSQL readiness', async () => {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const probe = (suffix) => fetch('http://127.0.0.1:' + server.address().port + '/api/health' + suffix);
  const marker = randomUUID();
  try {
    assert.equal((await probe('')).status, 200);
    const api = 'http://127.0.0.1:' + server.address().port + '/api';
    assert.equal((await fetch(api + '/wishlist')).status, 401);
    assert.equal((await fetch(api + '/unknown-fixture')).status, 404);
    assert.equal((await fetch(api + '/health', { headers: { Origin: 'https://untrusted.invalid' } })).status, 403);
    const { env } = await import('../src/config/env.js');
    const refresh = () => fetch(api + '/auth/refresh', { method: 'POST', headers: { Origin: env.clientOrigin } });
    for (let attempt = 0; attempt < 125; attempt++) {
      const response = await refresh();
      assert.equal(response.status, 401);
      assert.equal((await response.json()).session, 'guest');
    }
    assert.equal((await fetch(api + '/cart')).status, 200);
    assert.equal((await probe('/ready')).status, 200);
    await prisma.$executeRaw`INSERT INTO "_prisma_migrations" (id, checksum, migration_name)
      VALUES (${marker}, ${'0'.repeat(64)}, 'unfinished_readiness_fixture')`;
    const failed = await probe('/ready');
    assert.equal(failed.status, 503);
    assert.deepEqual(await failed.json(), { status: 'unavailable' });
    assert.equal((await probe('/live')).status, 200);
    await prisma.$executeRaw`DELETE FROM "_prisma_migrations" WHERE id = ${marker}`;
    assert.equal((await probe('/ready')).status, 200);
  } finally {
    await prisma.$executeRaw`DELETE FROM "_prisma_migrations" WHERE id = ${marker}`;
    await new Promise((resolve) => server.close(resolve));
    await prisma.$disconnect();
  }
});

it('production entry refuses an unmigrated schema and demo seed exits before writing', () => {
  const db = new URL(target);
  db.searchParams.set('schema', 'empty_' + randomUUID().replaceAll('-', ''));
  const env = { ...process.env, NODE_ENV: 'production', CLIENT_ORIGIN: 'https://store.example', COOKIE_SECURE: 'true',
    JWT_ACCESS_SECRET: randomUUID(), JWT_REFRESH_SECRET: randomUUID(), DATABASE_URL: db.href,
    RAZORPAY_KEY_ID: 'fixture-id', RAZORPAY_KEY_SECRET: randomUUID(), RAZORPAY_WEBHOOK_SECRET: randomUUID(),
    SMTP_HOST: 'localhost', SMTP_PORT: '587', SMTP_SECURE: 'false', SMTP_USER: '', SMTP_PASSWORD: '', SHIPPING_COUNTRIES: 'Fixture country' };
  for (const [entry, message] of [['../src/production.js', 'database is unavailable or migrations are incomplete'],
    ['../prisma/seed.js', 'Demo seeding requires a local development database']]) {
    const result = spawnSync(process.execPath, [fileURLToPath(new URL(entry, import.meta.url))], { env, encoding: 'utf8', timeout: 12000 });
    assert.equal(result.status, 1);
    assert.ok(result.stderr.includes(message));
    assert.ok(!result.stdout.includes('server_started'));
    assert.ok(!result.stderr.includes(db.href));
  }
});
