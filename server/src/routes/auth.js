import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { hasBlockedWord } from '../ai/moderation.js';
import { User, publicUser } from '../models/User.js';
import { HttpError, parseBody } from '../lib/httpError.js';
import { checkPassword, hashPassword } from '../lib/passwords.js';

const email = z.string().trim().toLowerCase().max(254).pipe(z.email('Enter a valid email'));
const signupBody = z.object({
  email,
  // Names show up in chat and on the leaderboard.
  name: z.string().trim().min(1, 'Enter your name').max(40)
    .refine((value) => !hasBlockedWord(value), 'Choose another name'),
  // bcrypt ignores everything after 72 bytes, so longer passwords are refused.
  password: z.string().min(6, 'Use at least 6 characters')
    .refine((value) => Buffer.byteLength(value) <= 72, 'Use at most 72 characters'),
});
const loginBody = z.object({ email, password: z.string().min(1, 'Enter your password').max(200) });

export function authRoutes({ signToken, requireUser }) {
  const router = Router();

  // Counts only wrong passwords, per email, so people sharing one IP don't block each other.
  const slowDownGuessing = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    skipSuccessfulRequests: true,
    keyGenerator: (req) => `login:${String(req.body?.email ?? '').trim().toLowerCase()}`,
    handler: (req, res) => res.status(429).json({ error: 'Too many wrong tries. Wait 15 minutes' }),
  });

  router.post('/signup', async (req, res) => {
    // A "role" sent by the browser is dropped here. Everyone who signs up is a fan.
    const { email, name, password } = parseBody(signupBody, req.body);
    if (await User.exists({ email })) throw new HttpError(409, 'This email already has an account');
    const passwordHash = await hashPassword(password);
    let user;
    try {
      user = await User.create({ email, name, passwordHash, role: 'fan' });
    } catch (error) {
      // Two signups at the same moment: the unique index lets only one win.
      if (error.code === 11000) throw new HttpError(409, 'This email already has an account');
      throw error;
    }
    res.status(201).json({ token: signToken(user), user: publicUser(user) });
  });

  router.post('/login', slowDownGuessing, async (req, res) => {
    const { email, password } = parseBody(loginBody, req.body);
    const user = await User.findOne({ email }).select('+passwordHash');
    if (!await checkPassword(password, user?.passwordHash)) throw new HttpError(401, 'Wrong email or password');
    res.json({ token: signToken(user), user: publicUser(user) });
  });

  router.get('/me', requireUser, (req, res) => res.json({ user: publicUser(req.user) }));

  return router;
}
