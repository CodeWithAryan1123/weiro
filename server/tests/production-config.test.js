import assert from 'node:assert/strict';
import { it } from 'node:test';
import { randomUUID } from 'node:crypto';
import { validateProduction } from '../src/config/production.js';

function fixtureConfig() {
  return { CLIENT_ORIGIN: 'https://store.example,https://other.example', COOKIE_SECURE: 'true', SHIPPING_COUNTRIES: 'Fixture country',
    JWT_ACCESS_SECRET: randomUUID(), JWT_REFRESH_SECRET: randomUUID(), DATABASE_URL: 'postgresql://localhost/test',
    RAZORPAY_KEY_ID: 'fixture-id', RAZORPAY_KEY_SECRET: randomUUID(), RAZORPAY_WEBHOOK_SECRET: randomUUID(), SMTP_HOST: 'localhost' };
}

it('rejects missing production dependencies and unsafe config without printing values', () => {
  const valid = fixtureConfig();
  validateProduction(valid);
  for (const key of Object.keys(valid)) {
    const input = { ...valid };
    delete input[key];
    assert.throws(() => validateProduction(input), { message: 'Invalid or missing production setting: ' + key });
  }
  for (const [key, value] of Object.entries({
    CLIENT_ORIGIN: 'https://store.example,http://other.example', COOKIE_SECURE: 'false', PORT: '5000oops',
    SMTP_PORT: '65536', SMTP_SECURE: 'yes', SHIPPING_COUNTRIES: ', ', DATABASE_URL: 'https://example.invalid/secret-value',
    JWT_ACCESS_SECRET: 'replace-with-a-long-random-access-secret', JWT_REFRESH_SECRET: valid.JWT_ACCESS_SECRET,
    RAZORPAY_KEY_ID: 'rzp_test_your_key_id', RAZORPAY_KEY_SECRET: 'your_test_key_secret', RAZORPAY_WEBHOOK_SECRET: 'your_webhook_secret',
  })) assert.throws(() => validateProduction({ ...valid, [key]: value }), { message: 'Invalid or missing production setting: ' + key });
});
