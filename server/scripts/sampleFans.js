import mongoose from 'mongoose';
import { ChatMessage } from '../src/models/ChatMessage.js';
import { Prediction } from '../src/models/Prediction.js';
import { BUCKETS, pointsFor } from '../src/services/predictions.js';

// Runs in each over of an earlier match, and what each made-up fan picked for the first overs:
// 0 means 0-5, 1 means 6-10 and 2 means 11+.
const RUNS = [7, 4, 12, 8, 9, 3, 14, 6, 11, 8];
const PICKS = {
  Meera: '10211121',
  Varun: '1121102',
  Ananya: '012110',
  Priya: '11110',
  Divya: '2021',
  Sameer: '110',
  Ritika: '21',
};

// Talk from before the first ball, so it fits whatever happens in the match. Oldest first.
const CHAT = [
  ['Meera', 'Who is everyone supporting today?'],
  ['Varun', 'Mumbai Monsoons, always!'],
  ['Ananya', 'Chennai Cyclones for me. Their bowling wins them matches'],
  ['Sameer', 'Ten overs each, so anything can happen'],
  ['Priya', 'I just want to see lots of sixes'],
  ['Divya', 'Has everyone made a prediction? Meera is way ahead'],
  ['Meera', 'Come and catch me'],
  ['Ritika', 'I always pick 11+ and I am always wrong'],
  ['Varun', 'Here we go, first ball coming up!'],
];
const MINUTE_MS = 60_000;

// Fills the leaderboard and chat of a temporary database, so they are not empty while you try the app.
// Game 0 is before the first real game, so these never mix with real overs.
export async function addSampleFans(mongoUri, matchId = 'demo') {
  await mongoose.connect(mongoUri);
  const ids = Object.fromEntries(Object.keys(PICKS).map((name) => [name, new mongoose.Types.ObjectId()]));
  await Prediction.insertMany(Object.entries(PICKS).flatMap(([userName, picks]) => {
    const userId = ids[userName];
    return [...picks].map((pick, i) => {
      const bucket = BUCKETS[pick];
      return { userId, userName, matchId, game: 0, innings: 1, over: i + 1, bucket, runs: RUNS[i], points: pointsFor(bucket, RUNS[i]) };
    });
  }));
  await ChatMessage.insertMany(CHAT.map(([name, text], i) => (
    { matchId, userId: ids[name], name, text, createdAt: new Date(Date.now() - (CHAT.length - i) * MINUTE_MS) })));
  await mongoose.disconnect();
}
