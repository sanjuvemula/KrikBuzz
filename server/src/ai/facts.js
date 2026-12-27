import { BALLS_PER_OVER, formatOvers, isInningsOver, isLegal, matchResult, OVERS_PER_INNINGS, runRate } from '../../../shared/scoring.js';
import { describeBall } from '../../../shared/describe.js';

// Every answer in "Ask the match" is written here, by code, from stored balls.
// `game` is { innings, balls, teams, previousResult }. Each function returns a sentence,
// or null when there is nothing to say yet.

const count = (number, word) => `${number} ${word}${number === 1 ? '' : 's'}`;
const score = (innings) => `${innings.runs}/${innings.wickets}`;
const listNames = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
const now = (game) => game.innings.at(-1);
const inningsOf = (game, team) => (team ? game.innings.filter((one) => one.battingTeam === team) : game.innings);
const forTeam = (team) => (team ? ` for ${team}` : '');

// Everyone who shares the best value, so a tie is never hidden.
function best(list, value) {
  const top = Math.max(...list.map(value));
  return list.filter((item) => value(item) === top);
}

const batterText = (one) => `${one.name} (${one.runs} off ${one.balls})`;
const bowlerText = (one) => `${one.name} (${one.wickets}/${one.runs} in ${formatOvers(one.legalBalls)} overs)`;

function topScorer(game, { team }) {
  const batters = inningsOf(game, team).flatMap((one) => one.batters);
  if (!batters.some((one) => one.runs > 0)) return 'Nobody has scored a run off the bat yet.';
  const top = best(batters, (one) => one.runs);
  if (top.length > 1) return `${listNames(top.map(batterText))} are level as top scorers${forTeam(team)} in this match.`;
  const [one] = top;
  return `${one.name} is the top scorer${forTeam(team)} in this match with ${count(one.runs, 'run')} off ${count(one.balls, 'ball')}.`;
}

function topBowler(game, { team }) {
  const bowlers = game.innings.filter((one) => !team || one.bowlingTeam === team).flatMap((one) => one.bowlers);
  const withWickets = bowlers.filter((one) => one.wickets > 0);
  if (!withWickets.length) return `No bowler has a wicket yet${forTeam(team)}.`;
  const top = best(withWickets, (one) => one.wickets);
  if (top.length > 1) return `${listNames(top.map(bowlerText))} have the most wickets${forTeam(team)} in this match.`;
  return `${top[0].name} has the most wickets${forTeam(team)} in this match: ${top[0].wickets}/${top[0].runs} in ${formatOvers(top[0].legalBalls)} overs.`;
}

function economy(game) {
  const bowlers = game.innings.flatMap((one) => one.bowlers).filter((one) => one.legalBalls >= 6);
  if (!bowlers.length) return 'No bowler has finished an over yet.';
  const rate = (one) => runRate(one.runs, one.legalBalls);
  const cheapest = best(bowlers, (one) => -rate(one))[0];
  const costliest = best(bowlers, rate)[0];
  return `Best economy: ${cheapest.name}, ${rate(cheapest)} runs an over. Most expensive: ${costliest.name}, ${rate(costliest)}. This counts bowlers with at least one full over.`;
}

function player(game, { player: name }) {
  if (!name) return null;
  const parts = [];
  for (const one of game.innings) {
    const batter = one.batters.find((item) => item.name === name);
    if (batter) {
      parts.push(`${name} has ${count(batter.runs, 'run')} off ${count(batter.balls, 'ball')}, with ${count(batter.fours, 'four')} and ${count(batter.sixes, 'six').replace('sixs', 'sixes')} (${batter.out ?? 'not out'}).`);
    }
    const bowler = one.bowlers.find((item) => item.name === name);
    if (bowler) parts.push(`${name} has bowled ${formatOvers(bowler.legalBalls)} overs for ${count(bowler.runs, 'run')} and ${count(bowler.wickets, 'wicket')}.`);
  }
  if (parts.length) return parts.join(' ');
  const team = game.teams.find((item) => item.players.includes(name));
  return `${name} plays for ${team.name} but has not batted or bowled in this match yet.`;
}

function boundaries(game, { team }) {
  return inningsOf(game, team).map((one) => {
    const total = (key) => one.batters.reduce((sum, batter) => sum + batter[key], 0);
    return `${one.battingTeam} have hit ${count(total('fours'), 'four')} and ${count(total('sixes'), 'six').replace('sixs', 'sixes')}.`;
  }).join(' ') || `${team} have not batted yet.`;
}

function chase(game) {
  const one = now(game);
  if (one.target === null) return `${one.battingTeam} are batting first, so there is no target yet. They are ${score(one)}.`;
  const need = one.target - one.runs;
  const left = OVERS_PER_INNINGS * 6 - one.legalBalls;
  if (isInningsOver(one)) return `The chase is over. ${matchResult(game.innings)}.`;
  return `${one.battingTeam} are chasing ${one.target}. They need ${count(need, 'run')} from ${count(left, 'ball')}, which is ${runRate(need, left)} an over.`;
}

function overRuns(game, { over, innings }) {
  const number = innings ?? now(game).number;
  const newest = game.balls.filter((ball) => ball.innings === number).at(-1);
  const wanted = over ?? newest?.over;
  const balls = game.balls.filter((ball) => ball.innings === number && ball.over === wanted);
  if (!balls.length) return `Over ${wanted} of innings ${number} has not been bowled.`;
  return overText(balls);
}

const isFinished = (balls) => balls.at(-1).inningsEnd || balls.filter(isLegal).length >= BALLS_PER_OVER;

// The last over that is finished, because the one being bowled now is not the last one yet.
function lastOver(game, { innings }) {
  const balls = game.balls.filter((ball) => !innings || ball.innings === innings);
  const finished = Object.values(Object.groupBy(balls, (ball) => `${ball.innings}-${ball.over}`)).filter(isFinished);
  return finished.length ? overText(finished.at(-1)) : 'No over has finished yet.';
}

function overText(balls) {
  const runs = balls.reduce((sum, ball) => sum + ball.batRuns + ball.extraRuns, 0);
  const wickets = balls.filter((ball) => ball.wicket).length;
  const unfinished = !isFinished(balls);
  return `Over ${balls[0].over} of innings ${balls[0].innings}, bowled by ${balls[0].bowler}, ${unfinished ? 'has' : 'had'} ${count(runs, 'run')} and ${count(wickets, 'wicket')}${unfinished ? ' so far' : ''}.`;
}

function bestOver(game) {
  const overs = Object.values(Object.groupBy(game.balls, (ball) => `${ball.innings}-${ball.over}`))
    .map((balls) => ({ ...balls[0], runs: balls.reduce((sum, ball) => sum + ball.batRuns + ball.extraRuns, 0) }));
  const [top] = best(overs, (one) => one.runs);
  return `The biggest over so far is over ${top.over} of innings ${top.innings}: ${count(top.runs, 'run')} for ${top.battingTeam} off ${top.bowler}.`;
}

function lastWicket(game) {
  const ball = game.balls.filter((one) => one.wicket).at(-1);
  if (!ball) return 'No wicket has fallen in this match yet.';
  return `The last wicket: ${describeBall(ball)}, bowling by ${ball.bowler}. ${ball.battingTeam} were ${ball.score.runs}/${ball.score.wickets} after ${ball.score.overs} overs.`;
}

function partnership(game) {
  const one = now(game);
  const since = one.fallOfWickets.at(-1)?.runs ?? 0;
  if (!one.striker || !one.nonStriker) return 'A new batter is just coming in, so there is no partnership yet.';
  return `${one.striker} and ${one.nonStriker} have put on ${count(one.runs - since, 'run')} together.`;
}

function atTheCrease(game) {
  const one = now(game);
  const batters = one.batters.filter((item) => !item.out).map(batterText);
  return `${listNames(batters)} ${batters.length === 1 ? 'is' : 'are'} batting for ${one.battingTeam}. ${bowlerText(one.bowlers.find((item) => item.name === one.bowler))} is bowling.`;
}

function extras(game, { team }) {
  return inningsOf(game, team).map((one) => {
    const { wide, noball, bye, legbye } = one.extras;
    return `${one.battingTeam} have ${count(wide + noball + bye + legbye, 'extra')}: ${wide} from wides, ${noball} from no-balls, ${bye} from byes and ${legbye} from leg byes.`;
  }).join(' ') || `${team} have not batted yet.`;
}

function result(game) {
  const finished = matchResult(game.innings);
  if (finished) return `${finished}.`;
  const before = game.previousResult ? ` The match before this one: ${game.previousResult}.` : '';
  return `This match is still being played. ${now(game).battingTeam} are ${score(now(game))}.${before}`;
}

export const FACTS = {
  score: {
    about: 'the current score, wickets or overs of a team or the match',
    answer: (game, { team }) => inningsOf(game, team)
      .map((one) => `${one.battingTeam} ${isInningsOver(one) ? 'finished on' : 'are'} ${score(one)} after ${formatOvers(one.legalBalls)} overs.`).join(' ')
      || `${team} have not batted yet.`,
  },
  top_scorer: { about: 'who has the most runs', answer: topScorer },
  top_bowler: { about: 'who has the most wickets or the best bowling', answer: topBowler },
  economy: { about: 'which bowler is cheapest or most expensive', answer: economy },
  player: { about: 'runs, balls, wickets or dismissal of one named player (needs "player")', answer: player },
  boundaries: { about: 'how many fours or sixes were hit', answer: boundaries },
  run_rate: {
    about: 'the current run rate',
    answer: (game) => `${now(game).battingTeam} are scoring at ${runRate(now(game).runs, now(game).legalBalls)} runs an over.`,
  },
  chase: { about: 'the target, runs needed, balls left or required run rate', answer: chase },
  over: { about: 'runs or wickets in one over, or in the over being bowled now (optional "over" and "innings")', answer: overRuns },
  last_over: { about: 'what happened in the last finished over', answer: lastOver },
  best_over: { about: 'the over with the most runs', answer: bestOver },
  last_ball: { about: 'what happened on the last ball', answer: (game) => {
    const ball = game.balls.at(-1);
    return `Ball ${ball.over - 1}.${ball.ballInOver}, ${ball.bowler} to ${ball.striker}: ${describeBall(ball)}.`;
  } },
  last_wicket: { about: 'the most recent wicket', answer: lastWicket },
  partnership: { about: 'runs added by the two batters now together', answer: partnership },
  at_the_crease: { about: 'who is batting or bowling right now', answer: atTheCrease },
  extras: { about: 'wides, no-balls, byes and leg byes', answer: extras },
  result: { about: 'who won, or who won the previous match', answer: result },
  teams: {
    about: 'which teams are playing',
    answer: (game) => `${game.teams[0].name} are playing ${game.teams[1].name}. It is a T10, so each team gets ${OVERS_PER_INNINGS} overs.`,
  },
};
