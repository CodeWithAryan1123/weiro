const required = [
  'CLIENT_ORIGIN', 'DATABASE_URL', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'COOKIE_SECURE',
  'RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET', 'SMTP_HOST', 'SHIPPING_COUNTRIES',
];

function check(condition, name) {
  if (!condition) throw new Error('Invalid or missing production setting: ' + name);
}

function port(value) {
  return /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 65535;
}

export function validateProduction(config) {
  for (const name of required) check(config[name]?.trim(), name);
  check(config.COOKIE_SECURE === 'true', 'COOKIE_SECURE');
  check(config.SHIPPING_COUNTRIES.split(',').every(country => country.trim()), 'SHIPPING_COUNTRIES');
  for (const value of config.CLIENT_ORIGIN.split(',')) {
    const url = URL.canParse(value.trim()) && new URL(value.trim());
    check(url && url.protocol === 'https:' && url.origin === value.trim().replace(/\/$/, ''), 'CLIENT_ORIGIN');
  }
  const db = URL.canParse(config.DATABASE_URL) && new URL(config.DATABASE_URL);
  check(db && ['postgres:', 'postgresql:'].includes(db.protocol) && db.hostname && db.pathname.length > 1, 'DATABASE_URL');
  for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET']) {
    check(config[key].trim().length >= 32 && !/^(development-.*-change-me|replace-with-a-long-random-.*-secret)$/.test(config[key]), key);
  }
  check(config.JWT_ACCESS_SECRET !== config.JWT_REFRESH_SECRET, 'JWT_REFRESH_SECRET');
  check(config.RAZORPAY_KEY_ID !== 'rzp_test_your_key_id', 'RAZORPAY_KEY_ID');
  check(config.RAZORPAY_KEY_SECRET !== 'your_test_key_secret', 'RAZORPAY_KEY_SECRET');
  check(config.RAZORPAY_WEBHOOK_SECRET !== 'your_webhook_secret', 'RAZORPAY_WEBHOOK_SECRET');
  check(port(config.PORT ?? '5000'), 'PORT');
  check(port(config.SMTP_PORT ?? '587'), 'SMTP_PORT');
  check([undefined, 'true', 'false'].includes(config.SMTP_SECURE), 'SMTP_SECURE');
  check(Boolean(config.SMTP_USER) === Boolean(config.SMTP_PASSWORD), 'SMTP_USER/SMTP_PASSWORD');
}
