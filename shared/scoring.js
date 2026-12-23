// Turns a list of balls into a scorecard. The server and the browser both use this
// file, so the two can never disagree about the score.

export const BALLS_PER_OVER = 6;
export const OVERS_PER_INNINGS = 10;
export const WICKETS_PER_INNINGS = 10;

// Wides and no-balls are bowled again, so they do not count towards the over.
export const isLegal = (ball) => ball.extraType !== 'wide' && ball.extraType !== 'noball';

// 27 legal balls is written 4.3: four full overs and three balls.
export const formatOvers = (legalBalls) =>
  `${Math.floor(legalBalls / BALLS_PER_OVER)}.${legalBalls % BALLS_PER_OVER}`;

// Runs per over, using real balls. 4.3 overs is 4.5 overs of cricket, not 4.3.
export const runRate = (runs, legalBalls) =>
  legalBalls === 0 ? 0 : Number(((runs * BALLS_PER_OVER) / legalBalls).toFixed(2));

export function createInnings({ number, battingTeam, bowlingTeam, target = null }) {
  return {
    number,
    battingTeam,
    bowlingTeam,
    target,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extras: { wide: 0, noball: 0, bye: 0, legbye: 0 },
    batters: [],
    bowlers: [],
    fallOfWickets: [],
    striker: null, // null means a new batter has to walk in
    nonStriker: null,
    bowler: null,
  };
}

function findOrAdd(list, name, blank) {
  let entry = list.find((item) => item.name === name);
  if (!entry) {
    entry = { name, ...blank };
    list.push(entry);
  }
  return entry;
}

const batterIn = (innings, name) =>
  findOrAdd(innings.batters, name, { runs: 0, balls: 0, fours: 0, sixes: 0, out: null });

const bowlerIn = (innings, name) =>
  findOrAdd(innings.bowlers, name, { legalBalls: 0, runs: 0, wickets: 0 });

// Runs the batters actually ran. A wide gives one penalty run that nobody ran.
function runsRun(ball) {
  if (ball.extraType === 'wide') return ball.extraRuns - 1;
  if (ball.extraType === 'bye' || ball.extraType === 'legbye') return ball.extraRuns;
  return ball.batRuns;
}

// Adds one ball to an innings, changing the innings object it is given.
export function applyBall(innings, ball) {
  const legal = isLegal(ball);
  const total = ball.batRuns + ball.extraRuns;
  const batter = batterIn(innings, ball.striker);
  batterIn(innings, ball.nonStriker);
  const bowler = bowlerIn(innings, ball.bowler);

  innings.runs += total;
  if (legal) innings.legalBalls += 1;
  if (ball.extraType) innings.extras[ball.extraType] += ball.extraRuns;

  batter.runs += ball.batRuns;
  if (ball.extraType !== 'wide') batter.balls += 1;
  if (ball.batRuns === 4) batter.fours += 1;
  if (ball.batRuns === 6) batter.sixes += 1;

  // Byes and leg byes are not the bowler's fault.
  const chargedToBowler = ball.extraType !== 'bye' && ball.extraType !== 'legbye';
  if (chargedToBowler) bowler.runs += total;
  if (legal) bowler.legalBalls += 1;

  innings.striker = ball.striker;
  innings.nonStriker = ball.nonStriker;
  innings.bowler = ball.bowler;

  if (ball.wicket) {
    innings.wickets += 1;
    if (ball.wicket.kind !== 'run out') bowler.wickets += 1;
    batterIn(innings, ball.wicket.playerOut).out = describeWicket(ball);
    innings.fallOfWickets.push({
      player: ball.wicket.playerOut,
      runs: innings.runs,
      wickets: innings.wickets,
      overs: formatOvers(innings.legalBalls),
    });
    if (ball.wicket.playerOut === innings.striker) innings.striker = null;
    else innings.nonStriker = null;
  }

  // Batters change ends for an odd number of runs, and again when the over ends.
  const overEnded = legal && innings.legalBalls % BALLS_PER_OVER === 0;
  const changedEnds = (runsRun(ball) % 2 === 1) !== overEnded;
  if (changedEnds) [innings.striker, innings.nonStriker] = [innings.nonStriker, innings.striker];
  return innings;
}

function describeWicket({ wicket, bowler }) {
  switch (wicket.kind) {
    case 'caught': return `c ${wicket.fielder} b ${bowler}`;
    case 'stumped': return `st ${wicket.fielder} b ${bowler}`;
    case 'run out': return `run out (${wicket.fielder})`;
    case 'lbw': return `lbw b ${bowler}`;
    default: return `b ${bowler}`;
  }
}

export const isInningsOver = (innings) =>
  innings.wickets >= WICKETS_PER_INNINGS ||
  innings.legalBalls >= OVERS_PER_INNINGS * BALLS_PER_OVER ||
  (innings.target !== null && innings.runs >= innings.target);

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

export function matchResult([first, second]) {
  if (!second || !isInningsOver(second)) return null;
  if (second.runs >= second.target) {
    return `${second.battingTeam} won by ${plural(WICKETS_PER_INNINGS - second.wickets, 'wicket')}`;
  }
  if (second.runs === first.runs) return 'Match tied';
  return `${first.battingTeam} won by ${plural(first.runs - second.runs, 'run')}`;
}

// Rebuilds both innings of one game from its stored balls, oldest first.
export function buildInnings(balls) {
  const innings = [];
  for (const ball of balls) {
    if (!innings[ball.innings - 1]) {
      innings[ball.innings - 1] = createInnings({
        number: ball.innings,
        battingTeam: ball.battingTeam,
        bowlingTeam: ball.bowlingTeam,
        target: ball.innings === 2 ? innings[0].runs + 1 : null,
      });
    }
    applyBall(innings[ball.innings - 1], ball);
  }
  return innings;
}

export const scoreLine = (innings) => ({
  runs: innings.runs,
  wickets: innings.wickets,
  overs: formatOvers(innings.legalBalls),
  runRate: runRate(innings.runs, innings.legalBalls),
  target: innings.target,
});

// The next over that has not started, worked out from the newest ball.
export function nextOver(ball) {
  if (!ball) return { game: 1, innings: 1, over: 1 };
  const { game, innings, over } = ball;
  if (ball.result) return { game: game + 1, innings: 1, over: 1 };
  if (!ball.inningsEnd && over < OVERS_PER_INNINGS) return { game, innings, over: over + 1 };
  return innings === 1 ? { game, innings: 2, over: 1 } : { game: game + 1, innings: 1, over: 1 };
}
