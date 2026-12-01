import bcrypt from 'bcryptjs';
import { prisma } from '../utils/prisma.js';
import { login, logout, publicUser, refresh, register } from '../services/auth.service.js';
import { consumeAccountLink, requestAccountEmail } from '../services/notification.service.js';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function validatePassword(password) { return typeof password === 'string' && password.length >= 8 && Buffer.byteLength(password, 'utf8') <= 72; }

export async function registerUser(request, response, next) {
  try {
    const { email, password, firstName, lastName } = request.body;
    if (!firstName?.trim() || !lastName?.trim() || !emailPattern.test(email?.trim() || '') || !validatePassword(password) || !firstName || !lastName) { const error = new Error('A valid email, first name, last name, and password of at least 8 characters and at most 72 UTF-8 bytes are required'); error.statusCode = 400; throw error; }
    response.status(201).json(await register({ email: email.trim(), password, firstName: firstName.trim(), lastName: lastName.trim() }, response));
  } catch (error) { next(error.code === 'P2002' ? Object.assign(new Error('An account with that email already exists'), { statusCode: 409 }) : error); }
}

export async function loginUser(request, response, next) {
  try { response.json({ user: await login(request.body, response) }); } catch (error) { next(error); }
}
export async function refreshSession(request, response, next) {
  const token = request.cookies?.weiro_refresh;
  try {
    response.json({ user: await refresh(token, response) });
  } catch (error) {
    if (error.statusCode === 401) {
      response.status(401).json({ error: error.message, session: token ? 'expired' : 'guest' });
    } else next(error);
  }
}
export async function logoutUser(request, response, next) { try { await logout(request, response); response.status(204).end(); } catch (error) { next(error); } }

export async function verifyEmail(request, response, next) {
  try {
    await consumeAccountLink(request.body.token, 'EMAIL_VERIFICATION');
    response.json({ message: 'Email verified successfully' });
  } catch (error) { next(error); }
}

export async function resendVerification(request, response, next) {
  try {
    await requestAccountEmail(request.body.email, 'EMAIL_VERIFICATION');
    response.json({ message: 'If that address needs verification, check your inbox for a link.' });
  } catch (error) { next(error); }
}

export async function forgotPassword(request, response, next) {
  try {
    await requestAccountEmail(request.body.email, 'PASSWORD_RESET');
    response.json({ message: 'If that email has an account, check your inbox for a reset link.' });
  } catch (error) { next(error); }
}

export async function resetPassword(request, response, next) {
  try {
    if (!validatePassword(request.body.password)) { const error = new Error('Password must have at least 8 characters and at most 72 UTF-8 bytes'); error.statusCode = 400; throw error; }
    await consumeAccountLink(request.body.token, 'PASSWORD_RESET', request.body.password);
    response.json({ message: 'Password reset successfully' });
  } catch (error) { next(error); }
}

export async function currentUser(request, response, next) { try { const user = await prisma.user.findUnique({ where: { id: request.userId } }); response.json(publicUser(user)); } catch (error) { next(error); } }

export async function updateProfile(request, response, next) {
  try {
    const { phone, firstName, lastName } = request.body;
    if ((phone != null && typeof phone !== 'string') || [firstName, lastName].some((value) => value !== undefined && !value.trim())) throw Object.assign(new Error('Invalid profile fields'), { statusCode: 400 });
    const user = await prisma.user.update({ where: { id: request.userId }, data: { firstName: firstName?.trim(), lastName: lastName?.trim(), phone } });
    response.json(publicUser(user));
  } catch (error) { next(error); }
}

export async function changePassword(request, response, next) {
  try {
    const user = await prisma.user.findUnique({ where: { id: request.userId } });
    if (!user?.passwordHash || !(await bcrypt.compare(request.body.currentPassword, user.passwordHash))) { const error = new Error('Current password is incorrect. Use password recovery to set a password if you signed up with Google.'); error.statusCode = 400; throw error; }
    if (!validatePassword(request.body.newPassword)) { const error = new Error('New password must have at least 8 characters and at most 72 UTF-8 bytes'); error.statusCode = 400; throw error; }
    const passwordHash = await bcrypt.hash(request.body.newPassword, 12);
    await prisma.$transaction(async tx => {
      const changed = await tx.user.updateMany({ where: { id: user.id, passwordHash: user.passwordHash }, data: { passwordHash } });
      if (!changed.count) throw Object.assign(new Error('Your password changed. Sign in again.'), { statusCode: 409 });
      await tx.refreshToken.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
    });
    response.json({ message: 'Password changed. Please sign in again.' });
  } catch (error) { next(error); }
}
