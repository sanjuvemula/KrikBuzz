import mongoose from 'mongoose';

const DAY_IN_SECONDS = 24 * 60 * 60;

const chatSchema = new mongoose.Schema({
  matchId: { type: String, required: true },
  userId: { type: mongoose.ObjectId, required: true },
  name: { type: String, required: true },
  text: { type: String, required: true },
  createdAt: { type: Date, default: Date.now },
}, { versionKey: false });

chatSchema.index({ matchId: 1, createdAt: -1 });
chatSchema.index({ createdAt: 1 }, { expireAfterSeconds: DAY_IN_SECONDS });

export const ChatMessage = mongoose.model('ChatMessage', chatSchema);

export const publicMessage = ({ _id, userId, name, text, createdAt }) => ({
  id: String(_id), userId: String(userId), name, text, createdAt,
});
