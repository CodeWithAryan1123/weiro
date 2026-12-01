export function badInput(message) {
  return Object.assign(new Error(message), { statusCode: 400 });
}

export function text(value, name) {
  if (typeof value !== 'string' || !value.trim()) throw badInput(name + ' must be non-empty text');
  return value.trim();
}

export function integer(value, name, min = 0, max = 2147483647) {
  if (typeof value !== 'number' && !(typeof value === 'string' && /^-?\d+$/.test(value.trim()))) throw badInput('Invalid ' + name);
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < min || n > max) throw badInput('Invalid ' + name);
  return n;
}

export function decimal(value, name, max) {
  if (!['number', 'string'].includes(typeof value) || !/^\d+(?:\.\d{1,2})?$/.test(String(value).trim()) || Number(value) > max) {
    throw badInput('Invalid ' + name);
  }
  return Number(value);
}

export function optionalBoolean(value, name, fallback) {
  if (value === undefined) return fallback;
  if (typeof value !== 'boolean') throw badInput(name + ' must be true or false');
  return value;
}
