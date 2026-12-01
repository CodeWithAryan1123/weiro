import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { it } from 'node:test';
import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import { request, readCookie, readJson, makeCustomer, prisma } from './commerce-fixtures.js';

it('verifies signed Google credentials, protects existing accounts, and links only after store sign-in', async t => {
  const clientId = 'store-fixture.apps.googleusercontent.com';
  t.mock.method(OAuth2Client.prototype, 'getFederatedSignonCertsAsync', async () => ({ certs: { fixture: publicKey } }));
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  const old = process.env.GOOGLE_CLIENT_ID;
  t.after(() => { if (old) process.env.GOOGLE_CLIENT_ID = old; else delete process.env.GOOGLE_CLIENT_ID; });
  delete process.env.GOOGLE_CLIENT_ID;
  assert.equal((await readJson(await request('/auth/google/config'))).enabled, false);
  process.env.GOOGLE_CLIENT_ID = clientId;
  const claims = { sub: randomUUID(), iss: 'https://accounts.google.com', aud: clientId,
    email: randomUUID() + '@gmail.com', email_verified: true, given_name: 'Fixture' };
  async function challenge() {
    const response = await request('/auth/google/challenge', { method: 'POST' });
    return { nonce: (await readJson(response)).nonce, cookie: readCookie(response, 'weiro_google_flow') };
  }
  function complete(flow, overrides = {}, path = 'login', cookies = []) {
    const credential = jwt.sign({ ...claims, nonce: flow.nonce, ...overrides }, privateKey,
      { algorithm: 'RS256', keyid: 'fixture', expiresIn: '5m' });
    return request('/auth/google/' + path, { method: 'POST', cookies: [flow.cookie, ...cookies], body: { credential } });
  }
  const first = await challenge();
  for (const invalid of [{ aud: 'other-app' }, { iss: 'other' }, { nonce: 'unrelated' }, { email_verified: false }]) {
    assert.equal((await complete(first, invalid)).status, 401);
  }
  const created = await complete(first);
  const { user } = await readJson(created);
  assert.equal(user.role, 'CUSTOMER');
  assert.equal((await readJson(await request('/account/me', { cookies: [readCookie(created, 'weiro_access')] }))).id, user.id);
  assert.equal((await complete(first)).status, 401);
  assert.equal((await readJson(await complete(await challenge()))).user.id, user.id);
  const owner = await makeCustomer();
  const other = { sub: randomUUID(), email: owner.user.email };
  assert.equal((await complete(await challenge(), other)).status, 409);
  assert.equal((await complete(await challenge(), other, 'link')).status, 401);
  assert.equal((await complete(await challenge(), { ...other, email: 'different@example.invalid' }, 'link', [owner.cookie])).status, 409);
  assert.equal((await readJson(await complete(await challenge(), other, 'link', [owner.cookie]))).user.id, owner.user.id);
  assert.equal((await readJson(await complete(await challenge(), other))).user.id, owner.user.id);
  assert.equal(await prisma.user.count({ where: { googleSubject: claims.sub } }), 1);
});
