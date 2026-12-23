import { User } from '../models/User.js';
import { checkPassword, hashPassword } from './passwords.js';

// Creates the test logins. This is the only way to become an admin.
export async function seedUsers(users) {
  for (const { email, password, name, role } of users) {
    if (!email || !password) continue;
    const existing = await User.findOne({ email: email.toLowerCase() }).select('+passwordHash');
    if (existing?.role === role && await checkPassword(password, existing.passwordHash)) continue;
    const passwordHash = await hashPassword(password);
    await User.updateOne({ email: email.toLowerCase() }, { $set: { name, role, passwordHash } }, { upsert: true });
  }
}
