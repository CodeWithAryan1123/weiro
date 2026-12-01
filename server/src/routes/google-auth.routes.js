import { randomBytes, createHash } from 'node:crypto';
import { Router } from 'express';
import { OAuth2Client } from 'google-auth-library';
import { env } from '../config/env.js';
import { requireAuth } from '../middlewares/auth.middleware.js';
import { prisma } from '../utils/prisma.js';
import { issueTokens, publicUser } from '../services/auth.service.js';

const router = Router();
const google = new OAuth2Client();
const cookie = 'weiro_google_flow';
const options = { httpOnly: true, secure: env.cookieSecure, sameSite: 'strict', path: '/api/auth/google' };
const hash = value => createHash('sha256').update(value).digest('hex');
const problem = (message, statusCode) => Object.assign(new Error(message), { statusCode });

router.get('/config', (_req, res) => res.set('Cache-Control', 'no-store').json({ enabled: Boolean(process.env.GOOGLE_CLIENT_ID) }));
router.post('/challenge', async (_req, res, next) => {
  try {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) throw problem('Google sign-in is unavailable.', 503);
    const secret = randomBytes(32).toString('base64url');
    const nonce = hash(secret);
    const maxAge = 10 * 60 * 1000;
    await prisma.$transaction([
      prisma.googleChallenge.deleteMany({ where: { expiresAt: { lte: new Date() } } }),
      prisma.googleChallenge.create({ data: { nonce, expiresAt: new Date(Date.now() + maxAge) } }),
    ]);
    res.cookie(cookie, secret, { ...options, maxAge }).set('Cache-Control', 'no-store').json({ clientId, nonce });
  } catch (err) { next(err); }
});

async function complete(req, res, next) {
  try {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) throw problem('Google sign-in is unavailable.', 503);
    const secret = req.cookies[cookie];
    if (!secret || typeof req.body.credential !== 'string') throw problem('Restart Google sign-in.', 401);
    let claims;
    try {
      const ticket = await google.verifyIdToken({ idToken: req.body.credential, audience: clientId });
      claims = ticket.getPayload();
    } catch { throw problem('Google sign-in could not be verified. Please try again.', 401); }
    const nonce = hash(secret);
    if (!claims?.sub || claims.nonce !== nonce || claims.email_verified !== true || typeof claims.email !== 'string') {
      throw problem('Restart sign-in with a verified Google account.', 401);
    }
    const email = claims.email.trim().toLowerCase();
    const user = await prisma.$transaction(async tx => {
      const consumed = await tx.googleChallenge.deleteMany({ where: { nonce, expiresAt: { gt: new Date() } } });
      if (!consumed.count) throw problem('This sign-in has expired. Please try again.', 401);
      const existing = await tx.user.findUnique({ where: { googleSubject: claims.sub } });
      if (req.userId) {
        if (existing?.id === req.userId) return existing;
        const linked = await tx.user.updateMany({ where: { id: req.userId, email, googleSubject: null },
          data: { googleSubject: claims.sub, emailVerifiedAt: new Date() } });
        if (!linked.count) throw problem('Use the Google account that matches your store email.', 409);
        return tx.user.findUniqueOrThrow({ where: { id: req.userId } });
      }
      if (existing) return existing;
      if (await tx.user.findUnique({ where: { email } })) {
        throw problem('Sign in with your existing method, then link Google from your account profile.', 409);
      }
      if (!email.endsWith('@gmail.com') && !claims.hd) {
        throw problem('Create an account with your email first, then link Google from your profile.', 409);
      }
      return tx.user.create({ data: { email, googleSubject: claims.sub, emailVerifiedAt: new Date(),
        firstName: claims.given_name || claims.name || email.split('@')[0], lastName: claims.family_name || '' } });
    });
    if (!req.userId) await issueTokens(res, user);
    res.clearCookie(cookie, options).set('Cache-Control', 'no-store').json({ user: publicUser(user) });
  } catch (err) { next(err); }
}
router.post('/login', complete);
router.post('/link', requireAuth, complete);
export default router;
