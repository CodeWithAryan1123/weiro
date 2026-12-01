import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { prisma } from '../utils/prisma.js';

async function authenticate(request, next, required) {
  const header = request.header('authorization');
  const token = request.cookies?.weiro_access || (header && header.startsWith('Bearer ') ? header.slice(7) : null);
  if (!token && !required) return next();
  if (!token) return next(Object.assign(new Error('Authentication required'), { statusCode: 401 }));
  try {
    const auth = jwt.verify(token, env.accessSecret);
    if (typeof auth.sub !== 'string' || !auth.sub) throw new Error('Missing session subject');
    request.auth = auth;
    request.userId = auth.sub;
  } catch {
    return next(Object.assign(new Error('Authentication session expired'), { statusCode: 401 }));
  }
  if (request.auth.sid) {
    try {
      const session = await prisma.refreshToken.findFirst({ where: { id: request.auth.sid, userId: request.userId, revokedAt: null },
        select: { id: true } });
      if (!session) return next(Object.assign(new Error('Authentication session expired'), { statusCode: 401 }));
    } catch (error) { return next(error); }
  }
  return next();
}

export function requireAuth(request, _response, next) {
  return authenticate(request, next, true);
}

export function optionalAuth(request, _response, next) {
  return authenticate(request, next, false);
}

export function requireRole(...roles) {
  return async (request, _response, next) => {
    try {
      const user = request.userId ? await prisma.user.findUnique({ where: { id: request.userId }, select: { role: true } }) : null;
      if (!user || !roles.includes(user.role)) { const error = new Error('Insufficient permissions'); error.statusCode = 403; return next(error); }
      request.auth.role = user.role;
      next();
    } catch (error) {
      next(error);
    }
  };
}
