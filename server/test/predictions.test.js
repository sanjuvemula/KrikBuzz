import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextOver } from '../../shared/scoring.js';
import { Prediction } from '../src/models/Prediction.js';
import { pointsFor, scorePredictions } from '../src/services/predictions.js';
import { bearer, connectFan, startTestServer, waitFor } from './helpers.js';

describe('points', () => {
  it('gives 10 for the right bucket and 3 for the one beside it', () => {
    const table = [0, 5, 6, 10, 11, 36].map((runs) => ['0-5', '6-10', '11+'].map((bucket) => pointsFor(bucket, runs)));
    expect(table).toEqual([[10, 3, 0], [10, 3, 0], [3, 10, 3], [3, 10, 3], [0, 3, 10], [0, 3, 10]]);
  });
});

describe('the next over', () => {
  it('moves across innings and matches', () => {
    const ball = { game: 4, innings: 1, over: 3 };
    expect(nextOver(null)).toEqual({ game: 1, innings: 1, over: 1 });
    expect(nextOver(ball)).toEqual({ game: 4, innings: 1, over: 4 });
    expect(nextOver({ ...ball, over: 10 })).toEqual({ game: 4, innings: 2, over: 1 });
    expect(nextOver({ ...ball, inningsEnd: true })).toEqual({ game: 4, innings: 2, over: 1 });
    expect(nextOver({ ...ball, innings: 2, over: 10 })).toEqual({ game: 5, innings: 1, over: 1 });
    expect(nextOver({ ...ball, innings: 2, inningsEnd: true, result: 'x' })).toEqual({ game: 5, innings: 1, over: 1 });
  });
});

describe('predicting', () => {
  let server;
  let fan;
  beforeEach(async () => {
    server = await startTestServer();
    fan = await server.signup();
  });
  afterEach(() => server?.stop());

  const predict = (body, token = fan.token) =>
    server.api.post('/api/matches/demo/predictions').set(token ? bearer(token) : {}).send(body);
  const board = async () => (await server.api.get('/api/matches/demo/leaderboard').expect(200)).body.leaderboard;
  const upcoming = async () => (await server.api.get('/api/matches/demo')).body.match.nextOver;
  const finishOver = async (place) => { while (!server.match.hasOverEnded(place)) await server.match.bowl(); };

  it('needs a login and a valid body', async () => {
    expect((await predict({ innings: 1, over: 2, bucket: '0-5' }, null)).status).toBe(401);
    for (const bad of [{ bucket: '7' }, { over: 0 }, { over: 11 }, { over: 1.5 }, { innings: 3 }, { over: '2' }]) {
      expect((await predict({ innings: 1, over: 2, bucket: '0-5', ...bad })).status).toBe(400);
    }
  });

  it('locks an over as soon as its first ball is bowled, even if that ball is a wide', async () => {
    await predict({ innings: 1, over: 1, bucket: '0-5' }).expect(201);
    await server.bowl(1);
    const late = await server.signup();
    expect((await predict({ innings: 1, over: 1, bucket: '0-5' }, late.token)).status).toBe(409);
    await predict({ innings: 1, over: 2, bucket: '0-5' }, late.token).expect(201);
    await server.bowl(12);
    expect((await predict({ innings: 1, over: 2, bucket: '6-10' }, fan.token)).status).toBe(409);
  });

  it('keeps only one prediction, even when many arrive at once', async () => {
    const tries = await Promise.all(['0-5', '6-10', '11+', '0-5', '11+'].map((bucket) => predict({ innings: 1, over: 1, bucket })));
    expect(tries.map((reply) => reply.status).sort()).toEqual([201, 409, 409, 409, 409]);
    expect(await Prediction.countDocuments()).toBe(1);
  });

  it('scores every fan after the over and tells everyone live', async () => {
    const others = [await server.signup(), await server.signup()];
    const place = await upcoming();
    const buckets = ['0-5', '6-10', '11+'];
    await Promise.all([fan, ...others].map(({ token }, i) => predict({ ...place, bucket: buckets[i] }, token).expect(201)));
    expect((await board()).map((row) => row.points)).toEqual([0, 0, 0]);

    const watcher = await connectFan(`${server.wsUrl}?matchId=demo`);
    await finishOver(place);
    await waitFor(() => watcher.messages.some((message) => message.type === 'leaderboard'));
    const { body } = await server.api.get('/api/matches/demo/balls');
    const runs = body.balls.filter((ball) => ball.over === 1).reduce((sum, ball) => sum + ball.batRuns + ball.extraRuns, 0);
    const expected = buckets.map((bucket) => pointsFor(bucket, runs)).sort((a, b) => b - a);
    const rows = await board();
    expect(rows.map((row) => row.points)).toEqual(expected);
    expect(rows.map((row) => row.rank)).toEqual([1, 2, 3]);
    expect(watcher.messages.find((message) => message.type === 'leaderboard').leaderboard).toEqual(rows);

    const mine = await server.api.get('/api/matches/demo/predictions/me').set(bearer(fan.token)).expect(200);
    expect(mine.body.predictions).toEqual([{ id: expect.any(String), ...place, bucket: '0-5', runs, points: pointsFor('0-5', runs) }]);
    watcher.ws.close();
  });

  it('does not add points twice', async () => {
    await predict({ innings: 1, over: 1, bucket: '6-10' }).expect(201);
    await finishOver({ game: 1, innings: 1, over: 1 });
    await vi.waitFor(async () => expect(await Prediction.countDocuments({ points: null })).toBe(0));
    const before = await board();
    await Promise.all([scorePredictions(server.match), scorePredictions(server.match)]);
    expect(await board()).toEqual(before);
  });

  it('works out missed points after a restart', async () => {
    await predict({ innings: 1, over: 1, bucket: '6-10' }).expect(201);
    server.match.onBall = () => {}; // as if the server died before scoring
    await finishOver({ game: 1, innings: 1, over: 1 });
    expect(await scorePredictions(server.match)).toBe(true);
    expect((await Prediction.findOne()).runs).not.toBeNull();
  });

  it('closes an over that was never bowled, with no points', async () => {
    await predict({ innings: 1, over: 10, bucket: '0-5' }).expect(201);
    server.match.innings[0].wickets = 10; // all out early
    expect(await scorePredictions(server.match)).toBe(true);
    expect(await Prediction.findOne().lean()).toMatchObject({ points: 0, runs: null });
    expect((await predict({ innings: 1, over: 9, bucket: '0-5' })).status).toBe(409);
  });

  it('always accepts the over it offers, through two whole matches', async () => {
    while (server.match.game < 3) {
      const place = await upcoming();
      expect((await predict({ ...place, bucket: '0-5' })).status).toBe(201);
      await server.bowl(1);
      while (JSON.stringify(await upcoming()) === JSON.stringify(place)) await server.bowl(1);
    }
    await vi.waitFor(async () => {
      expect(await Prediction.countDocuments({ points: null })).toBeLessThanOrEqual(2);
    });
  }, 60_000);
});
