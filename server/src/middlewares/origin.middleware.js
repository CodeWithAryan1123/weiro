import { env } from '../config/env.js';

const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);

export function requireTrustedMutationOrigin(request, _response, next) {
  if (safeMethods.has(request.method)) return next();
  const origin = request.header('origin');
  if (!origin) {
    const error = new Error('Origin header is required for state-changing requests');
    error.statusCode = 403;
    return next(error);
  }
  if (!env.clientOrigins.includes(origin)) {
    const error = new Error('Untrusted request origin');
    error.statusCode = 403;
    return next(error);
  }
  next();
}
