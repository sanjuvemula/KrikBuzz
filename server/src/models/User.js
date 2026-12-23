import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  name: { type: String, required: true, trim: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['fan', 'admin'], default: 'fan' },
}, { timestamps: true });

export const User = mongoose.model('User', userSchema);

export const publicUser = (user) => ({
  id: String(user._id), email: user.email, name: user.name, role: user.role,
});
