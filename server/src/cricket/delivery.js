import { BALLS_PER_OVER, OVERS_PER_INNINGS } from '../../../shared/scoring.js';
import { bowlersOf } from './teams.js';

// How often each result happens, out of about 1000 balls.
const OUTCOMES = [
  [300, { batRuns: 0 }],
  [330, { batRuns: 1 }],
  [90, { batRuns: 2 }],
  [10, { batRuns: 3 }],
  [130, { batRuns: 4 }],
  [65, { batRuns: 6 }],
  [55, { wicket: true }],
  [38, { extraType: 'wide', extraRuns: 1 }],
  [2, { extraType: 'wide', extraRuns: 5 }],
  [6, { extraType: 'noball', extraRuns: 1 }],
  [2, { extraType: 'noball', extraRuns: 1, batRuns: 4 }],
  [8, { extraType: 'legbye', extraRuns: 1 }],
  [4, { extraType: 'bye', extraRuns: 1 }],
];

export const WICKET_KINDS = [[55, 'caught'], [22, 'bowled'], [12, 'lbw'], [7, 'run out'], [4, 'stumped']];
export const LENGTHS = [[35, 'good length'], [25, 'full'], [20, 'short'], [12, 'yorker'], [8, 'slower ball']];
const ZONES = ['cover', 'point', 'third man', 'fine leg', 'square leg', 'midwicket', 'long on', 'long off'];

function pickWeighted(options, random) {
  const total = options.reduce((sum, [weight]) => sum + weight, 0);
  let left = random() * total;
  for (const [weight, value] of options) {
    left -= weight;
    if (left < 0) return value;
  }
  return options.at(-1)[1];
}

const pick = (list, random) => list[Math.floor(random() * list.length)];

// Batters swing harder in the last two overs: more boundaries and more wickets.
function outcomesFor(innings) {
  const deathOvers = innings.legalBalls >= (OVERS_PER_INNINGS - 2) * BALLS_PER_OVER;
  if (!deathOvers) return OUTCOMES;
  return OUTCOMES.map(([weight, result]) =>
    [result.batRuns >= 4 || result.wicket ? weight * 1.5 : weight, result]);
}

// Invents the next ball. `innings` is the score so far. Saves nothing.
export function nextDelivery(innings, battingTeam, bowlingTeam, random = Math.random) {
  const alreadyIn = new Set(innings.batters.map((batter) => batter.name));
  const waiting = battingTeam.players.filter((name) => !alreadyIn.has(name));
  const striker = innings.striker ?? waiting.shift();
  const nonStriker = innings.nonStriker ?? waiting.shift();

  // Five bowlers take turns, so nobody bowls twice in a row or more than two overs.
  const overIndex = Math.floor(innings.legalBalls / BALLS_PER_OVER);
  const bowlers = bowlersOf(bowlingTeam);
  const bowler = bowlers[overIndex % bowlers.length];

  const result = pickWeighted(outcomesFor(innings), random);
  let wicket = null;
  if (result.wicket) {
    const kind = pickWeighted(WICKET_KINDS, random);
    const needsFielder = kind === 'caught' || kind === 'run out';
    const keeper = bowlingTeam.players[4];
    wicket = {
      kind,
      playerOut: striker,
      fielder: needsFielder
        ? pick(bowlingTeam.players.filter((name) => name !== bowler), random)
        : kind === 'stumped' ? keeper : null,
    };
  }

  const batRuns = result.batRuns ?? 0;
  return {
    over: overIndex + 1,
    ballInOver: (innings.legalBalls % BALLS_PER_OVER) + 1,
    striker,
    nonStriker,
    bowler,
    batRuns,
    extraRuns: result.extraRuns ?? 0,
    extraType: result.extraType ?? null,
    wicket,
    length: result.extraType === 'wide' ? null : pickWeighted(LENGTHS, random),
    zone: batRuns > 0 ? pick(ZONES, random) : null,
  };
}
