import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { prisma } from '../utils/prisma.js';
import { queueAccountEmail } from './notification.service.js';

const ACCESS_COOKIE = 'weiro_access';
const REFRESH_COOKIE = 'weiro_refresh';
const accessOptions = { httpOnly: true, secure: env.cookieSecure, sameSite: 'strict', maxAge: 15 * 60 * 1000, path: '/' };
const refreshOptions = { httpOnly: true, secure: env.cookieSecure, sameSite: 'strict', maxAge: 30 * 24 * 60 * 60 * 1000, path: '/api/auth' };

function hash(value) { return crypto.createHash('sha256').update(value).digest('hex'); }
function createOpaqueToken() { return crypto.randomBytes(32).toString('hex'); }
function publicUser(user) { return { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName, phone: user.phone, role: user.role, emailVerifiedAt: user.emailVerifiedAt }; }

export async function issueTokens(response, user, database = prisma) {
  const refreshToken = createOpaqueToken();
  const session = await database.refreshToken.create({ data: { userId: user.id, tokenHash: hash(refreshToken), expiresAt: new Date(Date.now() + refreshOptions.maxAge) } });
  const accessToken = jwt.sign({ sub: user.id, role: user.role, sid: session.id }, env.accessSecret, { expiresIn: '15m' });
  response.cookie(ACCESS_COOKIE, accessToken, accessOptions);
  response.cookie(REFRESH_COOKIE, refreshToken, refreshOptions);
}

export async function register(input, response) {
  const passwordHash = await bcrypt.hash(input.password, 12);

  const user = await prisma.$transaction(async (transaction) => {
    const created = await transaction.user.create({ data: { email: input.email.trim().toLowerCase(), firstName: input.firstName, lastName: input.lastName, passwordHash } });
    await queueAccountEmail(transaction, created, 'EMAIL_VERIFICATION');
    return created;
  });
  await issueTokens(response, user);
  return { user: publicUser(user) };
}

export async function login(input, response) {
  const user = await prisma.user.findUnique({ where: { email: input.email.trim().toLowerCase() } });
  if (!user?.passwordHash || !(await bcrypt.compare(input.password, user.passwordHash))) {
    const error = new Error('Invalid email or password');
    error.statusCode = 401;
    throw error;
  }
  await issueTokens(response, user);
  return publicUser(user);
}

export async function refresh(refreshToken, response) {
  if (!refreshToken) { const error = new Error('Refresh session not found'); error.statusCode = 401; throw error; }
  // Consume and replace the token together so concurrent refreshes cannot both succeed.
  return prisma.$transaction(async transaction => {
    const tokenHash = hash(refreshToken);
    const consumed = await transaction.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null, expiresAt: { gt: new Date() } }, data: { revokedAt: new Date() },
    });
    if (!consumed.count) throw Object.assign(new Error('Refresh session expired'), { statusCode: 401 });
    const stored = await transaction.refreshToken.findUniqueOrThrow({ where: { tokenHash }, include: { user: true } });
    await issueTokens(response, stored.user, transaction);
    return publicUser(stored.user);
  });
}

export async function logout(request, response) {
  const refreshToken = request.cookies?.[REFRESH_COOKIE];
  if (refreshToken) await prisma.refreshToken.updateMany({ where: { tokenHash: hash(refreshToken), revokedAt: null }, data: { revokedAt: new Date() } });
  response.clearCookie(ACCESS_COOKIE, { ...accessOptions, maxAge: undefined });
  response.clearCookie(REFRESH_COOKIE, { ...refreshOptions, maxAge: undefined });
}

export { ACCESS_COOKIE, REFRESH_COOKIE, hash, publicUser };
