import { Ball } from '../models/Ball.js';
import { Prediction } from '../models/Prediction.js';
import { HttpError } from '../lib/httpError.js';

export const BUCKETS = ['0-5', '6-10', '11+'];
const bucketOf = (runs) => (runs <= 5 ? 0 : runs <= 10 ? 1 : 2);

// 10 points for the right bucket, 3 for the one beside it.
export function pointsFor(bucket, runs) {
  const distance = Math.abs(BUCKETS.indexOf(bucket) - bucketOf(runs));
  return [10, 3, 0][distance];
}

export async function placePrediction(match, user, { innings, over, bucket, game }) {
  // Without a game number we mean this game, or the next one if this one has finished.
  const place = { game: game ?? (match.isGameOver ? match.game + 1 : match.game), innings, over };
  if (place.game > match.game + 1) throw new HttpError(400, 'That match is too far ahead');
  if (match.hasOverStarted(place)) throw new HttpError(409, 'Predictions for this over are locked');
  try {
    return await Prediction.create({ userId: user._id, userName: user.name, matchId: match.id, ...place, bucket });
  } catch (error) {
    if (error.code === 11000) throw new HttpError(409, 'You already predicted this over');
    throw error;
  }
}

// Gives points for every finished over that still has none. It looks for all of them, not
// just the newest, so nothing is missed if the server restarts at the wrong moment.
export async function scorePredictions(match) {
  const waiting = await Prediction.aggregate([
    { $match: { matchId: match.id, points: null } },
    { $group: { _id: { game: '$game', innings: '$innings', over: '$over' } } },
  ]);
  const ended = waiting.map(({ _id }) => _id).filter((place) => match.hasOverEnded(place));
  for (const place of ended) {
    const where = { matchId: match.id, ...place };
    const balls = await Ball.find(where).select('batRuns extraRuns').lean();
    if (!balls.length) {
      // The innings ended early, so this over was never bowled.
      await Prediction.updateMany({ ...where, points: null }, { points: 0 });
      continue;
    }
    const runs = balls.reduce((sum, ball) => sum + ball.batRuns + ball.extraRuns, 0);
    for (const bucket of BUCKETS) {
      await Prediction.updateMany({ ...where, bucket, points: null }, { points: pointsFor(bucket, runs), runs });
    }
  }
  return ended.length > 0;
}

export async function getLeaderboard(matchId, limit = 100) {
  const rows = await Prediction.aggregate([
    { $match: { matchId } },
    { $sort: { createdAt: 1 } },
    {
      $group: {
        _id: '$userId',
        name: { $last: '$userName' },
        points: { $sum: '$points' }, // null counts as 0
        predictions: { $sum: 1 },
        correct: { $sum: { $cond: [{ $eq: ['$points', 10] }, 1, 0] } },
        first: { $first: '$createdAt' },
      },
    },
    // Same points: more right answers first, then whoever started earlier.
    { $sort: { points: -1, correct: -1, first: 1 } },
    { $limit: limit },
  ]);
  return rows.map(({ _id, name, points, predictions, correct }, i) => ({
    rank: i + 1, userId: String(_id), name, points, predictions, correct,
  }));
}
