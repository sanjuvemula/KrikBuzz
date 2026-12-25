import { outcomesFor, pickWeighted } from '../../../shared/odds.js';
import { BALLS_PER_OVER } from '../../../shared/scoring.js';
import { bowlersOf } from './teams.js';

export const WICKET_KINDS = [[55, 'caught'], [22, 'bowled'], [12, 'lbw'], [7, 'run out'], [4, 'stumped']];
export const LENGTHS = [[35, 'good length'], [25, 'full'], [20, 'short'], [12, 'yorker'], [8, 'slower ball']];
const ZONES = ['cover', 'point', 'third man', 'fine leg', 'square leg', 'midwicket', 'long on', 'long off'];

const pick = (list, random) => list[Math.floor(random() * list.length)];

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
