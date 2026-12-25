import { BALLS_PER_OVER, isLegal, OVERS_PER_INNINGS } from '../../../shared/scoring.js';

const count = (number, word) => `${number} ${word}${number === 1 ? '' : 's'}`;
const isBoundary = (ball) => ball.batRuns >= 4;

// Picks one true thing about this moment of the match, for a live line to mention: what the
// chase needs, how the batter is doing, and so on. Every number is a blank. The AI sees only
// the fact with its blanks, and code fills them in.
// `innings` already includes the ball. `before` is the ball bowled just before it, if any.
export function momentOf(ball, innings, before = null, random = Math.random) {
  const { runs, wickets, overs, target } = ball.score;
  const total = { team: ball.battingTeam, score: `${runs}/${wickets}` };
  if (ball.result) return { fact: 'This ball ends the match. {result}.', slots: { result: ball.result } };
  if (ball.inningsEnd) return { fact: 'This ball ends the innings. {team} finish on {score}.', slots: total };
  if (before && isBoundary(ball) && isBoundary(before) && before.innings === ball.innings && before.striker === ball.striker) {
    return { fact: '{batter} hit the ball before this one to the boundary too.', slots: {} };
  }

  const batter = innings.batters.find(({ name }) => name === ball.striker);
  const bowler = innings.bowlers.find(({ name }) => name === ball.bowler);
  const overEnded = isLegal(ball) && innings.legalBalls % BALLS_PER_OVER === 0;
  const moments = [overEnded
    ? { fact: 'The over ends with {team} on {score}.', slots: total }
    : { fact: '{team} are {score} after {overs} overs.', slots: { ...total, overs } }];
  if (target !== null) {
    const ballsLeft = OVERS_PER_INNINGS * BALLS_PER_OVER - innings.legalBalls;
    const needed = `${count(target - runs, 'run')} from ${count(ballsLeft, 'ball')}`;
    moments.push({ fact: '{team} now need {needed} to win.', slots: { team: ball.battingTeam, needed } });
  }
  if (!ball.extraType && batter.balls > 1) {
    const slots = { innings: `${batter.runs} off ${batter.balls} balls` };
    moments.push({ fact: ball.wicket ? '{batter} is out for {innings}.' : '{batter} now has {innings}.', slots });
  }
  if (ball.wicket && ball.wicket.kind !== 'run out') {
    moments.push({ fact: '{bowler} now has {wickets} in this innings.', slots: { wickets: count(bowler.wickets, 'wicket') } });
  }
  return moments[Math.floor(random() * moments.length)];
}
