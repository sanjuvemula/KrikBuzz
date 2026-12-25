import { BALLS_PER_OVER, OVERS_PER_INNINGS } from './scoring.js';

// How often each result happens, out of about 1000 balls. The simulator uses these to bowl,
// and the win chance uses the same ones to play the rest of the match in advance.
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

// Batters swing harder in the last two overs: more boundaries and more wickets.
const LAST_OVERS = OUTCOMES.map(([weight, result]) =>
  [result.batRuns >= 4 || result.wicket ? weight * 1.5 : weight, result]);

export const outcomesFor = ({ legalBalls }) =>
  (legalBalls >= (OVERS_PER_INNINGS - 2) * BALLS_PER_OVER ? LAST_OVERS : OUTCOMES);

export function pickWeighted(options, random) {
  let left = random() * options.reduce((sum, [weight]) => sum + weight, 0);
  for (const [weight, value] of options) {
    left -= weight;
    if (left < 0) return value;
  }
  return options.at(-1)[1];
}
