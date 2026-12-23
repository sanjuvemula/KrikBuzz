import mongoose from 'mongoose';

const summarySchema = new mongoose.Schema({
  matchId: { type: String, required: true },
  game: { type: Number, required: true },
  innings: { type: Number, required: true },
  headline: String,
  highlights: [String],
  source: { type: String, enum: ['ai', 'auto'] },
  createdAt: { type: Date, default: Date.now, expires: 24 * 60 * 60 },
}, { versionKey: false });

summarySchema.index({ matchId: 1, game: 1, innings: 1 }, { unique: true });

export const Summary = mongoose.model('Summary', summarySchema);
