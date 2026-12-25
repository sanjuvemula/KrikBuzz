import { isInningsOver, isLegal } from './scoring.js';
import { outcomesFor, pickWeighted } from './odds.js';

const TRIES = 400;

// Random numbers that always come out the same for the same seed (the "mulberry32" recipe).
// The seed is the ball's number, so every fan sees the same win chance.
function seededRandom(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

// Bowls the rest of an innings and returns the final total. Only the numbers matter here.
function playOut({ runs, wickets, legalBalls, target }, random) {
  const now = { runs, wickets, legalBalls, target };
  while (!isInningsOver(now)) {
    const result = pickWeighted(outcomesFor(now), random);
    now.runs += (result.batRuns ?? 0) + (result.extraRuns ?? 0);
    if (isLegal(result)) now.legalBalls += 1;
    if (result.wicket) now.wickets += 1;
  }
  return now.runs;
}

// Plays the rest of the match 400 times and counts who wins. A tie counts as half a win each.
// Returns the chance for the team batting first, and the likely range of their total.
export function forecast([first, second], seed) {
  const random = seededRandom(seed);
  const start = second ?? { runs: 0, wickets: 0, legalBalls: 0 };
  const totals = [];
  let firstWins = 0;
  for (let i = 0; i < TRIES; i += 1) {
    const total = playOut(first, random);
    const chase = playOut({ ...start, target: total + 1 }, random);
    totals.push(total);
    if (chase < total) firstWins += 1;
    else if (chase === total) firstWins += 0.5;
  }
  totals.sort((a, b) => a - b);
  const finished = second && isInningsOver(second);
  const percent = Math.round((firstWins * 100) / TRIES);
  return {
    // Until the last ball nothing is certain, so it never says 0 or 100 early.
    firstTeam: finished ? percent : Math.min(99, Math.max(1, percent)),
    total: isInningsOver(first) ? null : [totals[TRIES * 0.1], totals[TRIES * 0.9]],
  };
}
