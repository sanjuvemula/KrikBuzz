import { Ball, ballsAfter } from '../models/Ball.js';
import { applyBall, buildInnings, createInnings, isInningsOver, matchResult, nextOver, scoreLine } from '../../../shared/scoring.js';
import { nextDelivery } from '../cricket/delivery.js';
import { teamsForGame } from '../cricket/teams.js';

const GAMES_TO_KEEP = 3;
const DUPLICATE_KEY = 11000;
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// One never-ending match. It bowls a ball, saves it, then tells everyone.
//
// Two servers can run the same match. Both try to bowl the next ball, but the unique
// index on (matchId, seq) lets only one save it. The other reads the winner's ball.
export class LiveMatch {
  // comment(ball) returns the commentary for a new ball without waiting for anything.
  // onBall(ball, from) hears every ball. from is 'me', 'database' or 'bus'.
  constructor({ id, title, intervalMs, random = Math.random, comment = () => null, onBall = () => {} }) {
    Object.assign(this, { id, title, intervalMs, random, comment, onBall });
    this.lastSeq = 0;
    this.lastBall = null;
    this.lastBallAt = null;
    this.nextBallAt = 0;
    this.running = false;
    this.line = Promise.resolve();
    this.startGame(1, 1);
  }

  startGame(game, firstSeq) {
    this.game = game;
    this.gameStartSeq = firstSeq;
    this.teams = teamsForGame(game);
    this.innings = [firstInnings(this.teams)];
  }

  // After a restart, the stored balls tell us exactly where the match was.
  async load() {
    const last = await Ball.findOne({ matchId: this.id }).sort({ seq: -1 }).lean();
    if (!last) return;
    const balls = await Ball.find({ matchId: this.id, game: last.game }).sort({ seq: 1 }).lean();
    this.startGame(last.game, balls[0].seq);
    this.innings = buildInnings(balls);
    this.lastSeq = last.seq;
    this.lastBall = last;
    this.lastBallAt = last.bowledAt.getTime();
  }

  async start() {
    await this.load();
    this.running = true;
    this.run();
  }

  async run() {
    while (this.running) {
      const wait = this.nextBallAt - Date.now();
      if (wait > 0) {
        await sleep(Math.min(wait, 200));
        continue;
      }
      try {
        await this.inLine(() => this.tryToBowl());
      } catch (error) {
        console.error('Could not bowl, trying again:', error.message);
        await sleep(500);
      }
    }
  }

  async stop() {
    this.running = false;
    await this.line;
  }

  // Everything that changes the match waits for the thing before it, so two balls
  // can never get the same number.
  inLine(work) {
    const result = this.line.then(work);
    this.line = result.catch(() => {});
    return result;
  }

  // Bowls one ball now. If another server takes the number first, tries the next one.
  bowl() {
    return this.inLine(async () => {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const ball = await this.tryToBowl();
        if (ball) return ball;
      }
      throw new Error('Another server kept bowling first');
    });
  }

  // The innings the next ball belongs to. There is no break between innings or games,
  // because fans must get a ball at least every 3 seconds.
  whatComesNext() {
    const current = this.innings.at(-1);
    if (!isInningsOver(current)) {
      return { game: this.game, teams: this.teams, innings: [...this.innings.slice(0, -1), structuredClone(current)] };
    }
    if (this.innings.length === 1) {
      return { game: this.game, teams: this.teams, innings: [current, secondInnings(current)] };
    }
    const teams = teamsForGame(this.game + 1);
    return { game: this.game + 1, teams, innings: [firstInnings(teams)] };
  }

  // Returns the ball, or null if the number was already taken.
  async tryToBowl() {
    const startedAt = Date.now();
    const { game, teams, innings } = this.whatComesNext();
    const current = innings.at(-1); // a copy: if saving fails, the real score has not moved
    const teamNamed = (name) => teams.find((team) => team.name === name);
    const delivery = nextDelivery(current, teamNamed(current.battingTeam), teamNamed(current.bowlingTeam), this.random);
    applyBall(current, delivery);

    const ball = {
      matchId: this.id,
      seq: this.lastSeq + 1,
      game,
      innings: current.number,
      battingTeam: current.battingTeam,
      bowlingTeam: current.bowlingTeam,
      ...delivery,
      score: scoreLine(current),
      inningsEnd: isInningsOver(current),
      result: matchResult(innings),
      bowledAt: new Date(startedAt),
    };
    ball.commentary = this.comment(ball);

    try {
      await Ball.create(ball);
    } catch (error) {
      if (error.code !== DUPLICATE_KEY) throw error;
      await this.catchUp();
      return null;
    }
    this.accept(ball, 'me');
    // Counted from the start, so a slow database doesn't slow the match.
    this.nextBallAt = startedAt + this.intervalMs;
    return ball;
  }

  // Our number was taken, so either another server bowled or our own save worked and its
  // reply got lost. Either way the database is right, and we announce what we missed.
  async catchUp() {
    for (const ball of await ballsAfter(this.id, this.lastSeq)) this.accept(ball, 'database');
  }

  // A ball that another server told us about.
  receive(ball) {
    return this.inLine(async () => {
      if (ball.seq <= this.lastSeq) return;
      if (ball.seq === this.lastSeq + 1) this.accept(ball, 'bus');
      else await this.catchUp(); // a message got lost on the way
    });
  }

  // The only place where the score moves.
  accept(ball, from) {
    if (ball.game !== this.game) {
      this.startGame(ball.game, ball.seq);
      if (from === 'me') this.removeOldGames();
    }
    if (ball.innings === 2 && this.innings.length === 1) this.innings.push(secondInnings(this.innings[0]));
    applyBall(this.innings.at(-1), ball);
    this.lastSeq = ball.seq;
    this.lastBall = ball;
    this.lastBallAt = Date.now();
    this.nextBallAt = this.lastBallAt + this.intervalMs;
    this.onBall(ball, from);
  }

  // The free database is small, so only the newest games are kept.
  removeOldGames() {
    Ball.deleteMany({ matchId: this.id, game: { $lte: this.game - GAMES_TO_KEEP } })
      .catch((error) => console.error('Could not remove old games:', error.message));
  }

  get isGameOver() {
    return this.innings.length === 2 && isInningsOver(this.innings[1]);
  }

  hasOverStarted({ game, innings, over }) {
    if (game !== this.game) return game < this.game;
    if (innings !== this.innings.length) return innings < this.innings.length;
    if (isInningsOver(this.innings.at(-1))) return true; // it will never be bowled
    return this.lastBall?.game === game && over <= this.lastBall.over;
  }

  hasOverEnded({ game, innings, over }) {
    if (game !== this.game) return game < this.game;
    if (innings !== this.innings.length) return innings < this.innings.length;
    const current = this.innings.at(-1);
    return isInningsOver(current) || current.legalBalls >= over * 6;
  }

  summary() {
    return {
      id: this.id,
      title: this.title,
      status: 'live',
      format: 'T10',
      game: this.game,
      teams: this.teams.map(({ name, short }) => ({ name, short })),
      innings: this.innings.map((innings) => ({
        number: innings.number, battingTeam: innings.battingTeam, ...scoreLine(innings),
      })),
      nextOver: nextOver(this.lastBall),
      lastSeq: this.lastSeq,
      gameStartSeq: this.gameStartSeq,
    };
  }
}

const firstInnings = ([batting, bowling]) =>
  createInnings({ number: 1, battingTeam: batting.name, bowlingTeam: bowling.name });

const secondInnings = (first) =>
  createInnings({ number: 2, battingTeam: first.bowlingTeam, bowlingTeam: first.battingTeam, target: first.runs + 1 });
