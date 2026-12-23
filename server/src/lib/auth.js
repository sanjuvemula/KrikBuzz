import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { User } from '../models/User.js';
import { HttpError } from './httpError.js';

export function createAuth(secret) {
  // The token says who you are, not what you may do.
  const signToken = (user) =>
    jwt.sign({}, secret, { subject: String(user._id), expiresIn: '7d', algorithm: 'HS256' });

  // Finds who sent the request, if anyone. A bad token is still an error.
  async function findUser(req, res, next) {
    const header = req.get('authorization');
    if (!header) return next();
    const [scheme, token] = header.split(' ');
    if (scheme.toLowerCase() !== 'bearer' || !token) throw new HttpError(401, 'Log in first');
    let userId;
    try {
      userId = jwt.verify(token, secret, { algorithms: ['HS256'] }).sub;
    } catch {
      throw new HttpError(401, 'Your login has expired. Log in again');
    }
    // The role is read from the database every time, so a changed role works at once.
    const user = mongoose.isValidObjectId(userId) ? await User.findById(userId).lean() : null;
    if (!user) throw new HttpError(401, 'This account no longer exists');
    req.user = user;
    return next();
  }

  const requireUser = [findUser, (req, res, next) => {
    if (!req.user) throw new HttpError(401, 'Log in first');
    next();
  }];

  function requireAdmin(req, res, next) {
    if (req.user.role !== 'admin') throw new HttpError(403, 'Only admins can do this');
    next();
  }

  return { signToken, findUser, requireUser, requireAdmin };
}
