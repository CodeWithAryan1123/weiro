import { requireAuth } from './auth.middleware.js';
import { badInput } from '../utils/input.js';

export function jsonObject(request, _response, next) {
  if (['POST', 'PUT', 'PATCH'].includes(request.method)) {
    request.body ??= {};
    if (typeof request.body !== 'object' || Array.isArray(request.body)) return next(badInput('Expected a JSON object'));
  }
  next();
}

export function stringFields(...fields) {
  return (request, _response, next) => {
    for (const field of fields) {
      if (request.body?.[field] !== undefined && typeof request.body[field] !== 'string') return next(badInput(field + ' must be text'));
    }
    next();
  };
}

export function requireFields(fields) {
  return (request, _response, next) => {
    const missing = fields.filter((field) => request.body?.[field] == null || request.body[field] === '');
    if (missing.length) {
      const error = new Error(`Missing required fields: ${missing.join(', ')}`);
      error.statusCode = 400;
      return next(error);
    }
    next();
  };
}

export function requireUser(request, _response, next) {
  return requireAuth(request, _response, next);
}
