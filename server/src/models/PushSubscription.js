import mongoose from 'mongoose';

const pushSchema = new mongoose.Schema({
  endpoint: { type: String, required: true, unique: true },
  keys: { p256dh: String, auth: String },
  matchId: { type: String, required: true },
  lastGame: { type: Number, required: true }, // alerts stop after this game
  createdAt: { type: Date, default: Date.now, expires: 24 * 60 * 60 },
}, { versionKey: false });

export const PushSubscription = mongoose.model('PushSubscription', pushSchema);
