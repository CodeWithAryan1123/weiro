import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validateCoupon } from '../src/controllers/coupon.controller.js';
import { createAddress } from '../src/controllers/address.controller.js';
import { errorHandler, notFound } from '../src/middlewares/error.middleware.js';

describe('Coupon Controller Validation', () => {
  it('returns 400 when coupon code is missing', async () => {
    let passedError;
    await validateCoupon({ body: {} }, {}, (err) => { passedError = err; });
    assert.equal(passedError?.statusCode, 400);
  });

  it('returns 400 when coupon code is not a string', async () => {
    let passedError;
    await validateCoupon({ body: { code: 12345 } }, {}, (err) => { passedError = err; });
    assert.equal(passedError?.statusCode, 400);
  });
});

describe('Address Controller Validation', () => {
  it('returns 400 when required address fields are missing', async () => {
    let passedError;
    await createAddress({ userId: 'u1', body: { firstName: 'Asha' } }, {}, (err) => { passedError = err; });
    assert.equal(passedError?.statusCode, 400);
  });
});

describe('Error Middleware', () => {
  it('notFound creates 404 error', () => {
    let passedError;
    notFound({ method: 'GET', originalUrl: '/api/unknown' }, {}, (err) => { passedError = err; });
    assert.equal(passedError?.statusCode, 404);
  });

  it('errorHandler masks 500 error details in production', () => {
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    let statusSent;
    let jsonSent;
    const res = {
      status(code) { statusSent = code; return this; },
      json(payload) { jsonSent = payload; },
    };
    const origError = console.error;
    console.error = () => {};
    try {
      errorHandler(new Error('Sensitive DB error'), { method: 'GET', originalUrl: '/api/test' }, res, () => {});
    } finally {
      console.error = origError;
      process.env.NODE_ENV = prevEnv;
    }
    assert.equal(statusSent, 500);
    assert.deepEqual(jsonSent, { error: 'Internal server error' });
  });
});
