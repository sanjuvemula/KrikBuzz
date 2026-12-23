import mongoose from 'mongoose';

const WEEK_IN_SECONDS = 7 * 24 * 60 * 60;

const predictionSchema = new mongoose.Schema({
  userId: { type: mongoose.ObjectId, required: true },
  userName: { type: String, required: true },
  matchId: { type: String, required: true },
  game: { type: Number, required: true },
  innings: { type: Number, required: true },
  over: { type: Number, required: true },
  bucket: { type: String, required: true },
  points: { type: Number, default: null }, // null until the over ends
  runs: { type: Number, default: null }, // stays null if the over was never bowled
  createdAt: { type: Date, default: Date.now },
}, { versionKey: false });

// The database itself refuses a second prediction for the same over.
predictionSchema.index({ userId: 1, matchId: 1, game: 1, innings: 1, over: 1 }, { unique: true });
predictionSchema.index({ matchId: 1, points: 1 });
// MongoDB deletes them after a week, so the leaderboard always covers the last 7 days.
predictionSchema.index({ createdAt: 1 }, { expireAfterSeconds: WEEK_IN_SECONDS });

export const Prediction = mongoose.model('Prediction', predictionSchema);

export const publicPrediction = ({ _id, game, innings, over, bucket, points, runs }) => ({
  id: String(_id), game, innings, over, bucket, points, runs,
});
