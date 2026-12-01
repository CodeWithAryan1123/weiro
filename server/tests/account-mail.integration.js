import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { it } from 'node:test';

const target = process.env.TEST_DATABASE_URL;
if (!target || !/(?:^|[_-])test(?:[_-]|$)/.test(new URL(target).pathname.slice(1))) throw new Error('Select a disposable test database');
Object.assign(process.env, { DATABASE_URL: target, NODE_ENV: 'test', SMTP_HOST: '', CLIENT_ORIGIN: 'http://localhost:5173' });
const { default: app } = await import('../src/app.js');
const { prisma } = await import('../src/utils/prisma.js');
const { deliverAccountMail } = await import('../src/services/notification.service.js');

it('delivers routed verification and reset links, retries delivery and consumes links once', async () => {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const email = randomUUID() + '@example.invalid';
  const password = randomUUID();
  const replacement = randomUUID();
  const inbox = [];
  async function post(route, body, cookie) {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/auth/' + route, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: process.env.CLIENT_ORIGIN, ...(cookie && { Cookie: cookie }) },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  }
  const job = (type) => prisma.notificationLog.findFirstOrThrow({ where: { email, type }, orderBy: { createdAt: 'desc' } });
  async function capture(id, path) {
    await Promise.all([0, 1].map(() => deliverAccountMail(id, async (message) => { inbox.push(message); })));
    const message = inbox.at(-1);
    assert.equal(message.to, email);
    const link = new URL(message.text.match(/https?:\/\/\S+/)[0]);
    assert.equal(link.origin, process.env.CLIENT_ORIGIN);
    assert.equal(link.pathname, path);
    const token = new URLSearchParams(link.hash.slice(1)).get('token');
    assert.match(token, /^[a-f0-9]{64}$/);
    return token;
  }
  try {
    const registered = await post('register', { email, password, firstName: 'Mail', lastName: 'Fixture' });
    assert.equal(registered.status, 201);
    assert.deepEqual(Object.keys(registered.body), ['user']);
    assert.deepEqual(await post('refresh'), { status: 401, body: { error: 'Refresh session not found', session: 'guest' } });
    assert.deepEqual(await post('refresh', undefined, 'weiro_refresh=' + randomUUID()),
      { status: 401, body: { error: 'Refresh session expired', session: 'expired' } });
    const verify = await job('EMAIL_VERIFICATION');
    await deliverAccountMail(verify.id, async () => { throw new Error('fixture mail outage'); });
    assert.equal((await job('EMAIL_VERIFICATION')).status, 'RETRY');
    await prisma.notificationLog.update({ where: { id: verify.id }, data: { nextAttemptAt: new Date(0) } });
    const first = await capture(verify.id, '/verify-email');
    assert.equal(inbox.length, 1);
    await prisma.authToken.update({ where: { id: verify.id }, data: { expiresAt: new Date(0) } });
    assert.equal((await post('verify-email', { token: first })).status, 400);
    await prisma.notificationLog.update({ where: { id: verify.id }, data: { createdAt: new Date(Date.now() - 70000) } });
    assert.equal((await post('resend-verification', { email })).status, 200);
    const code = await capture((await job('EMAIL_VERIFICATION')).id, '/verify-email');
    const verifyResults = await Promise.all([0, 1].map(() => post('verify-email', { token: code })));
    assert.deepEqual(verifyResults.map((r) => r.status).sort(), [200, 400]);
    assert.ok((await prisma.user.findUniqueOrThrow({ where: { email } })).emailVerifiedAt);
    const missing = randomUUID() + '@example.invalid';
    assert.deepEqual(await post('resend-verification', { email }), await post('resend-verification', { email: missing }));
    assert.deepEqual(await post('forgot-password', { email }), await post('forgot-password', { email: missing }));
    const reset = await capture((await job('PASSWORD_RESET')).id, '/reset-password');
    assert.equal((await post('verify-email', { token: reset })).status, 400);
    const resets = await Promise.all([0, 1].map(() => post('reset-password', { token: reset, password: replacement })));
    assert.deepEqual(resets.map((r) => r.status).sort(), [200, 400]);
    assert.equal(await prisma.refreshToken.count({ where: { userId: registered.body.user.id, revokedAt: null } }), 0);
    assert.equal((await post('login', { email, password })).status, 401);
    assert.equal((await post('login', { email, password: replacement })).status, 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await prisma.notificationLog.deleteMany({ where: { email } });
    await prisma.user.deleteMany({ where: { email } });
    await prisma.$disconnect();
  }
});
