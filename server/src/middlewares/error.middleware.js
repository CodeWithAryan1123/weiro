import { logError } from '../utils/logger.js';
import { Prisma } from '@prisma/client';

const databaseConflicts = {
  P2002: [409, 'A record with those details already exists'],
  P2003: [409, 'The operation conflicts with a related record'],
  P2025: [404, 'The requested record was not found'],
};

export function notFound(request, _response, next) {
  const error = new Error(`Route not found: ${request.method} ${request.originalUrl}`);
  error.statusCode = 404;
  next(error);
}

export function errorHandler(error, request, response, _next) {
  const conflict = error instanceof Prisma.PrismaClientKnownRequestError && databaseConflicts[error.code];
  if (conflict) return response.status(conflict[0]).json({ error: conflict[1] });
  if (error.type === 'entity.parse.failed') return response.status(400).json({ error: 'Invalid JSON body' });
  const statusCode = error.statusCode || 500;
  if (statusCode >= 500) {
    logError('unhandled_error', error, { method: request.method, route: request.route?.path });
  }
  const message = statusCode === 500 && process.env.NODE_ENV === 'production'
    ? 'Internal server error'
    : error.message;
  response.status(statusCode).json({ error: message });
}
