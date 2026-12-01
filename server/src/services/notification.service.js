import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { prisma } from '../utils/prisma.js';

const templates = {
  EMAIL_VERIFICATION: { path: '/verify-email', subject: 'Verify your WEIRO email', hours: 24 },
  PASSWORD_RESET: { path: '/reset-password', subject: 'Reset your WEIRO password', hours: 1 },
};
const transporter = env.smtpHost && nodemailer.createTransport({
  host: env.smtpHost, port: env.smtpPort, secure: env.smtpSecure,
  auth: env.smtpUser ? { user: env.smtpUser, pass: env.smtpPassword } : undefined,
  connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 30000,
});
const hash = (value) => crypto.createHash('sha256').update(value).digest('hex');
const secret = () => crypto.randomBytes(32).toString('hex');
const invalidLink = () => Object.assign(new Error('This link is invalid or expired. Request a new link.'), { statusCode: 400 });

export async function queueAccountEmail(tx, user, type) {
  const token = await tx.authToken.create({ data: { userId: user.id, type, tokenHash: hash(secret()),
    expiresAt: new Date(Date.now() + templates[type].hours * 3600000) } });
  await tx.notificationLog.create({ data: { id: token.id, userId: user.id, email: user.email, type,
    status: 'QUEUED', nextAttemptAt: new Date() } });
}

export async function requestAccountEmail(email, type) {
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    throw Object.assign(new Error('Enter a valid email address'), { statusCode: 400 });
  }
  await prisma.$transaction(async (tx) => {
    const [user] = await tx.$queryRaw`SELECT id, email, "emailVerifiedAt" FROM "User"
      WHERE email = ${email.trim().toLowerCase()} FOR UPDATE`;
    if (!user || (type === 'EMAIL_VERIFICATION' && user.emailVerifiedAt)) return;
    const recent = await tx.notificationLog.findFirst({ where: { userId: user.id, type,
      createdAt: { gt: new Date(Date.now() - 60000) }, status: { in: ['QUEUED', 'SENDING', 'SENT', 'RETRY'] } } });
    if (!recent) await queueAccountEmail(tx, user, type);
  });
}

export async function consumeAccountLink(raw, type, password) {
  if (typeof raw !== 'string' || !/^[a-f0-9]{64}$/.test(raw)) throw invalidLink();
  const tokenHash = hash(raw);
  const token = await prisma.authToken.findUnique({ where: { tokenHash } });
  if (!token || token.type !== type || token.consumedAt || token.expiresAt <= new Date()) throw invalidLink();
  const passwordHash = password && await bcrypt.hash(password, 12);
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${token.userId} FOR UPDATE`;
    const now = new Date();
    const claimed = await tx.authToken.updateMany({ where: { tokenHash, type, consumedAt: null, expiresAt: { gt: now } }, data: { consumedAt: now } });
    if (!claimed.count) throw invalidLink();
    await tx.authToken.updateMany({ where: { userId: token.userId, type, consumedAt: null }, data: { consumedAt: now } });
    await tx.user.update({ where: { id: token.userId }, data: type === 'PASSWORD_RESET' ? { passwordHash } : { emailVerifiedAt: now } });
    if (type === 'PASSWORD_RESET') await tx.refreshToken.updateMany({ where: { userId: token.userId, revokedAt: null }, data: { revokedAt: now } });
  });
}

export async function deliverAccountMail(id, send = (message) => transporter.sendMail(message)) {
  const now = new Date();
  const raw = secret();
  const job = await prisma.$transaction(async (tx) => {
    const claimed = await tx.notificationLog.updateMany({ where: { id, nextAttemptAt: { lte: now } },
      data: { status: 'SENDING', attempts: { increment: 1 }, nextAttemptAt: new Date(Date.now() + 120000) } });
    if (!claimed.count) return null;
    const row = await tx.notificationLog.findUniqueOrThrow({ where: { id } });
    const token = await tx.authToken.updateMany({ where: { id, userId: row.userId ?? '', type: row.type, consumedAt: null, expiresAt: { gt: now } }, data: { tokenHash: hash(raw) } });
    if (token.count) return row;
    await tx.notificationLog.update({ where: { id }, data: { status: 'EXPIRED', nextAttemptAt: null } });
    return null;
  });
  if (!job) return;
  const template = templates[job.type];
  let data;
  try {
    const link = new URL(template.path, env.clientOrigin);
    if (env.nodeEnv === 'production' && link.protocol !== 'https:') throw new Error('HTTPS required');
    link.hash = new URLSearchParams({ token: raw }).toString();
    await send({ from: env.smtpFrom, to: job.email, subject: template.subject,
      text: template.subject + ' by opening this link:\n\n' + link.href + '\n\nIf you did not request this, you can ignore this message.' });
    data = { status: 'SENT', nextAttemptAt: null };
  } catch {
    data = { status: 'RETRY', nextAttemptAt: new Date(Date.now() + Math.min(900000, 30000 * 2 ** Math.min(job.attempts, 5))) };
  }
  await prisma.notificationLog.updateMany({ where: { id, attempts: job.attempts, status: 'SENDING' }, data });
}

export async function deliverDueAccountMail() {
  const jobs = await prisma.notificationLog.findMany({ where: { nextAttemptAt: { lte: new Date() }, type: { in: Object.keys(templates) } },
    orderBy: { nextAttemptAt: 'asc' }, take: 10, select: { id: true } });
  for (const { id } of jobs) await deliverAccountMail(id);
}

