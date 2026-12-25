import mongoose from 'mongoose';

const ballSchema = new mongoose.Schema({
  matchId: { type: String, required: true },
  seq: { type: Number, required: true }, // never goes back, even when a new game starts
  game: { type: Number, required: true }, // the demo match loops: game 1, 2, 3...
  innings: { type: Number, required: true },
  over: { type: Number, required: true }, // first over is 1
  ballInOver: { type: Number, required: true },
  battingTeam: String,
  bowlingTeam: String,
  striker: String,
  nonStriker: String,
  bowler: String,
  batRuns: Number,
  extraRuns: Number,
  extraType: { type: String, enum: ['wide', 'noball', 'bye', 'legbye', null], default: null },
  wicket: {
    type: new mongoose.Schema({ kind: String, playerOut: String, fielder: String }, { _id: false }),
    default: null,
  },
  length: String,
  zone: String,
  commentary: {
    type: new mongoose.Schema({ text: String, source: { type: String, enum: ['ai', 'live', 'auto'] } }, { _id: false }),
    default: null,
  },
  score: { runs: Number, wickets: Number, overs: String, runRate: Number, target: Number },
  inningsEnd: Boolean,
  result: String, // only on the last ball of a game
  bowledAt: Date,
}, { versionKey: false });

// The database itself refuses two balls with the same number.
ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });
ballSchema.index({ matchId: 1, game: 1, seq: 1 });

export const Ball = mongoose.model('Ball', ballSchema);

export const ballsAfter = (matchId, since) =>
  Ball.find({ matchId, seq: { $gt: since } }).sort({ seq: 1 }).select('-_id').lean();
