import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { requireTrustedMutationOrigin } from '../src/middlewares/origin.middleware.js';
import { optionalAuth, requireAuth } from '../src/middlewares/auth.middleware.js';
import { requireFields } from '../src/middlewares/validation.middleware.js';
import { env } from '../src/config/env.js';

function mockReq({ method = 'GET', headers = {}, cookies = {}, body = {} } = {}) {
  return {
    method,
    cookies,
    body,
    header(name) {
      return headers[name.toLowerCase()];
    },
  };
}

describe('CSRF Origin Middleware', () => {
  it('allows safe GET requests without Origin header', () => {
    let calledWith;
    requireTrustedMutationOrigin(mockReq({ method: 'GET' }), {}, (err) => { calledWith = err; });
    assert.equal(calledWith, undefined);
  });

  it('rejects POST requests missing Origin header with 403', () => {
    let calledWith;
    requireTrustedMutationOrigin(mockReq({ method: 'POST' }), {}, (err) => { calledWith = err; });
    assert.equal(calledWith?.statusCode, 403);
  });

  it('rejects POST requests from untrusted Origin with 403', () => {
    let calledWith;
    requireTrustedMutationOrigin(mockReq({ method: 'POST', headers: { origin: 'https://evil.example' } }), {}, (err) => { calledWith = err; });
    assert.equal(calledWith?.statusCode, 403);
  });

  it('allows POST requests from configured client origin', () => {
    let calledWith;
    requireTrustedMutationOrigin(mockReq({ method: 'POST', headers: { origin: env.clientOrigin } }), {}, (err) => { calledWith = err; });
    assert.equal(calledWith, undefined);
  });
});

describe('Auth Middleware', () => {
  it('rejects requests without token with 401', () => {
    let calledWith;
    requireAuth(mockReq(), {}, (err) => { calledWith = err; });
    assert.equal(calledWith?.statusCode, 401);
  });

  it('rejects invalid JWT with 401', () => {
    let calledWith;
    requireAuth(mockReq({ cookies: { weiro_access: 'not-a-jwt' } }), {}, (err) => { calledWith = err; });
    assert.equal(calledWith?.statusCode, 401);
  });

  it('attaches userId for valid JWT', () => {
    const token = jwt.sign({ sub: 'user-123' }, env.accessSecret, { expiresIn: '5m' });
    const req = mockReq({ cookies: { weiro_access: token } });
    let calledWith;
    requireAuth(req, {}, (err) => { calledWith = err; });
    assert.equal(calledWith, undefined);
    assert.equal(req.userId, 'user-123');
  });

  it('allows a guest when optional auth has no credentials', () => {
    const req = mockReq();
    optionalAuth(req, {}, (error) => assert.equal(error, undefined));
    assert.equal(req.userId, undefined);
  });

  it('rejects an expired credential on an optional auth route', () => {
    const token = jwt.sign({ sub: 'user-123' }, env.accessSecret, { expiresIn: -1 });
    const req = mockReq({ cookies: { weiro_access: token } });
    optionalAuth(req, {}, (error) => assert.equal(error?.statusCode, 401));
    assert.equal(req.userId, undefined);
  });
});

describe('Validation Middleware', () => {
  it('rejects missing required fields with 400', () => {
    let calledWith;
    requireFields(['email', 'password'])(mockReq({ body: { email: 'a@b.com' } }), {}, (err) => { calledWith = err; });
    assert.equal(calledWith?.statusCode, 400);
    assert.match(calledWith?.message, /password/);
  });

  it('passes when all required fields are present', () => {
    let calledWith;
    requireFields(['email', 'password'])(mockReq({ body: { email: 'a@b.com', password: 'secret' } }), {}, (err) => { calledWith = err; });
    assert.equal(calledWith, undefined);
  });
});
