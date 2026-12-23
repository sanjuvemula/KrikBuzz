import { Ball, ballsAfter } from '../models/Ball.js';
import { applyBall, buildInnings, createInnings, isInningsOver, matchResult, scoreLine } from '../../../shared/scoring.js';
import { nextDelivery } from '../cricket/delivery.js';
import { teamsForGame } from '../cricket/teams.js';

const GAMES_TO_KEEP = 3;
const DUPLICATE_KEY = 11000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// One never-ending match. It bowls a ball, saves it, then tells everyone.
export class LiveMatch {
  constructor({ id, title, intervalMs, random = Math.random, onBall = () => {} }) {
    Object.assign(this, { id, title, intervalMs, random, onBall });
    this.lastSeq = 0;
    this.lastBallAt = null;
    this.running = false;
    this.line = Promise.resolve();
    this.startGame(1);
  }

  startGame(game) {
    this.game = game;
    this.teams = teamsForGame(game);
    this.gameStartSeq = this.lastSeq + 1;
    this.innings = [createInnings({
      number: 1, battingTeam: this.teams[0].name, bowlingTeam: this.teams[1].name,
    })];
  }

  // After a restart, the stored balls tell us exactly where the match was.
  async load() {
    const last = await Ball.findOne({ matchId: this.id }).sort({ seq: -1 }).lean();
    if (!last) return;
    const balls = await Ball.find({ matchId: this.id, game: last.game }).sort({ seq: 1 }).lean();
    this.game = last.game;
    this.teams = teamsForGame(last.game);
    this.innings = buildInnings(balls);
    this.gameStartSeq = balls[0].seq;
    this.lastSeq = last.seq;
    this.lastBallAt = last.bowledAt;
  }

  async start() {
    await this.load();
    this.running = true;
    this.loop = this.run();
  }

  async run() {
    while (this.running) {
      const startedAt = Date.now();
      try {
        await this.bowl();
      } catch (error) {
        console.error('Could not bowl, trying again:', error.message);
      }
      // Take away the time spent saving, so a slow database doesn't slow the match.
      await sleep(Math.max(0, this.intervalMs - (Date.now() - startedAt)));
    }
  }

  async stop() {
    this.running = false;
    await this.line;
  }

  // Every ball waits for the one before it, so two can never get the same number.
  bowl() {
    const result = this.line.then(() => this.bowlNow());
    this.line = result.catch(() => {});
    return result;
  }

  // Works out which innings the next ball belongs to. There is no break between innings
  // or games, because fans must get a ball at least every 3 seconds.
  moveOnIfInningsOver() {
    const current = this.innings.at(-1);
    if (!isInningsOver(current)) return;
    if (this.innings.length === 2) {
      this.startGame(this.game + 1);
      this.removeOldGames();
      return;
    }
    this.innings.push(createInnings({
      number: 2,
      battingTeam: current.bowlingTeam,
      bowlingTeam: current.battingTeam,
      target: current.runs + 1,
    }));
  }

  async bowlNow() {
    this.moveOnIfInningsOver();
    const current = this.innings.at(-1);
    const battingTeam = this.teams.find((team) => team.name === current.battingTeam);
    const bowlingTeam = this.teams.find((team) => team.name === current.bowlingTeam);
    const delivery = nextDelivery(current, battingTeam, bowlingTeam, this.random);

    // Score a copy first. If saving fails, the real score has not moved.
    const after = applyBall(structuredClone(current), delivery);
    const inningsAfter = [...this.innings.slice(0, -1), after];
    const ball = {
      matchId: this.id,
      seq: this.lastSeq + 1,
      game: this.game,
      innings: current.number,
      battingTeam: battingTeam.name,
      bowlingTeam: bowlingTeam.name,
      ...delivery,
      score: scoreLine(after),
      inningsEnd: isInningsOver(after),
      result: matchResult(inningsAfter),
      bowledAt: new Date(),
    };

    try {
      await Ball.create(ball);
    } catch (error) {
      if (error.code !== DUPLICATE_KEY) throw error;
      return this.catchUpWithDatabase();
    }
    this.innings = inningsAfter;
    this.announce(ball);
    return ball;
  }

  // The number is already taken: our save worked but its reply got lost, or a second copy
  // of the server is running during a deploy. Trust the database and announce what we missed.
  async catchUpWithDatabase() {
    const missed = await ballsAfter(this.id, this.lastSeq);
    await this.load();
    missed.forEach((ball) => this.announce(ball));
    return missed.at(-1);
  }

  announce(ball) {
    this.lastSeq = ball.seq;
    this.lastBallAt = ball.bowledAt;
    this.onBall(ball);
  }

  // The free database is small, so only the newest games are kept.
  removeOldGames() {
    Ball.deleteMany({ matchId: this.id, game: { $lte: this.game - GAMES_TO_KEEP } })
      .catch((error) => console.error('Could not remove old games:', error.message));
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
      lastSeq: this.lastSeq,
      gameStartSeq: this.gameStartSeq,
    };
  }
}
