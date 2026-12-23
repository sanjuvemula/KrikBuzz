import { describe, expect, it } from 'vitest';
import { applyBall, buildInnings, createInnings, formatOvers, isInningsOver, matchResult, runRate } from '../../shared/scoring.js';
import { nextDelivery } from '../src/cricket/delivery.js';
import { teamsForGame } from '../src/cricket/teams.js';

const fresh = (extra = {}) => createInnings({ number: 1, battingTeam: 'A', bowlingTeam: 'B', ...extra });
const ball = (extra = {}) => ({
  striker: 'S', nonStriker: 'N', bowler: 'W', batRuns: 0, extraRuns: 0, extraType: null, wicket: null, ...extra,
});

describe('overs and run rate', () => {
  it('writes overs in cricket style', () => {
    expect([0, 5, 6, 27].map(formatOvers)).toEqual(['0.0', '0.5', '1.0', '4.3']);
  });
  it('uses balls for the run rate, not the printed overs', () => {
    expect(runRate(45, 27)).toBe(10);
    expect(runRate(5, 0)).toBe(0);
  });
});

describe('one ball', () => {
  it('counts a wide in the total but not in the over or for the batter', () => {
    const innings = applyBall(fresh(), ball({ extraType: 'wide', extraRuns: 1 }));
    expect(innings).toMatchObject({ runs: 1, legalBalls: 0, striker: 'S', extras: { wide: 1 } });
    expect(innings.batters[0]).toMatchObject({ runs: 0, balls: 0 });
    expect(innings.bowlers[0]).toMatchObject({ runs: 1, legalBalls: 0 });
  });
  it('gives the batter the runs hit off a no-ball, and one extra', () => {
    const innings = applyBall(fresh(), ball({ extraType: 'noball', extraRuns: 1, batRuns: 4 }));
    expect(innings).toMatchObject({ runs: 5, legalBalls: 0, extras: { noball: 1 } });
    expect(innings.batters[0]).toMatchObject({ runs: 4, balls: 1, fours: 1 });
  });
  it('does not charge byes to the bowler, and the batters cross', () => {
    const innings = applyBall(fresh(), ball({ extraType: 'bye', extraRuns: 1 }));
    expect(innings).toMatchObject({ runs: 1, legalBalls: 1, striker: 'N', nonStriker: 'S' });
    expect(innings.bowlers[0]).toMatchObject({ runs: 0, legalBalls: 1 });
  });
  it('changes ends for odd runs only', () => {
    expect(applyBall(fresh(), ball({ batRuns: 1 })).striker).toBe('N');
    expect(applyBall(fresh(), ball({ batRuns: 2 })).striker).toBe('S');
  });
  it('changes ends after the over, so a single off ball six keeps the strike', () => {
    const lastBall = { legalBalls: 5 };
    expect(applyBall({ ...fresh(), ...lastBall }, ball()).striker).toBe('N');
    expect(applyBall({ ...fresh(), ...lastBall }, ball({ batRuns: 1 })).striker).toBe('S');
  });
  it('credits the bowler for a catch but not for a run out', () => {
    const out = (kind) => applyBall(fresh(), ball({ wicket: { kind, playerOut: 'S', fielder: 'F' } }));
    expect(out('caught').bowlers[0].wickets).toBe(1);
    expect(out('caught').batters[0].out).toBe('c F b W');
    expect(out('run out').bowlers[0].wickets).toBe(0);
    expect(out('run out')).toMatchObject({ wickets: 1, striker: null, nonStriker: 'N' });
  });
});

describe('results', () => {
  const pair = (first, second) => [
    { ...fresh(), ...first },
    { ...fresh({ number: 2, target: first.runs + 1 }), battingTeam: 'B', ...second },
  ];
  it('knows when a chase is won, lost or tied', () => {
    expect(matchResult(pair({ runs: 80 }, { runs: 82, wickets: 3 }))).toBe('B won by 7 wickets');
    expect(matchResult(pair({ runs: 80 }, { runs: 79, legalBalls: 60 }))).toBe('A won by 1 run');
    expect(matchResult(pair({ runs: 80 }, { runs: 80, wickets: 10 }))).toBe('Match tied');
    expect(matchResult(pair({ runs: 80 }, { runs: 80, wickets: 9, legalBalls: 59 }))).toBeNull();
  });
});

describe('the simulator over 300 innings', () => {
  it('always produces legal cricket that adds up', () => {
    const [batting, bowling] = teamsForGame(1);
    for (let n = 0; n < 300; n += 1) {
      const innings = fresh();
      const balls = [];
      while (!isInningsOver(innings)) {
        const next = { innings: 1, battingTeam: 'A', bowlingTeam: 'B', ...nextDelivery(innings, batting, bowling) };
        expect(next.striker).toBeTruthy();
        expect(next.nonStriker).toBeTruthy();
        expect(next.striker).not.toBe(next.nonStriker);
        balls.push(next);
        applyBall(innings, next);
      }
      const sum = (list, key) => list.reduce((total, item) => total + item[key], 0);
      const extras = Object.values(innings.extras).reduce((a, b) => a + b, 0);
      expect(sum(innings.batters, 'runs') + extras).toBe(innings.runs);
      expect(sum(innings.bowlers, 'legalBalls')).toBe(innings.legalBalls);
      expect(innings.batters.filter((batter) => batter.out)).toHaveLength(innings.wickets);
      expect(Math.max(...innings.bowlers.map((bowler) => bowler.legalBalls))).toBeLessThanOrEqual(12);
      expect(buildInnings(balls)[0]).toEqual(innings);
    }
  });
});
