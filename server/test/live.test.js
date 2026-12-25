import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { buildInnings, scoreLine } from '../../shared/scoring.js';
import { LiveMatch } from '../src/live/LiveMatch.js';
import { Ball } from '../src/models/Ball.js';
import { connectFan, range, startTestServer, waitFor } from './helpers.js';

let server;
beforeEach(async () => { server = await startTestServer(); });
afterEach(async () => {
  vi.restoreAllMocks();
  await server?.stop();
});

const seqs = (balls) => balls.map((ball) => ball.seq);
const getBalls = async (since) => (await server.api.get(`/api/matches/demo/balls?since=${since}`).expect(200)).body.balls;
const connect = (since) => connectFan(`${server.wsUrl}?matchId=demo&since=${since}`);

it('answers health, matches and unknown links correctly', async () => {
  expect((await server.api.get('/api/health').expect(200)).body).toEqual({ status: 'ok' });
  expect((await server.api.get('/api/matches').expect(200)).body.matches[0]).toMatchObject({ id: 'demo', status: 'live' });
  await server.api.get('/api/matches/nope/balls').expect(404);
  await server.api.get('/api/nope').expect(404);
});

it('returns every ball after since, in order', async () => {
  await server.bowl(10);
  expect(seqs(await getBalls(0))).toEqual(range(1, 10));
  expect(seqs(await getBalls(7))).toEqual([8, 9, 10]);
  expect(await getBalls(10)).toEqual([]);
  for (const bad of ['-1', 'abc', '1.5']) await server.api.get(`/api/matches/demo/balls?since=${bad}`).expect(400);
});

it('stores a score on every ball that matches a full recount, across several games', async () => {
  await server.bowl(450);
  const balls = await getBalls(0);
  const games = Map.groupBy(balls, (ball) => ball.game);
  expect(games.size).toBeGreaterThan(2);
  for (const game of games.values()) {
    game.forEach((ball, i) => {
      expect(scoreLine(buildInnings(game.slice(0, i + 1)).at(-1))).toEqual(ball.score);
    });
  }
  const finished = [...games.values()].slice(0, -1);
  expect(finished.every((game) => game.at(-1).result && game.at(-1).inningsEnd)).toBe(true);
});

it('gives different numbers to balls bowled at the same moment', async () => {
  const balls = await Promise.all(range(1, 20).map(() => server.match.bowl()));
  expect(seqs(balls)).toEqual(range(1, 20));
});

it('continues the same innings after a restart', async () => {
  await server.bowl(90);
  const restarted = new LiveMatch({ id: 'demo', title: 'x', intervalMs: 50 });
  await restarted.load();
  expect(restarted.summary()).toEqual({ ...server.match.summary(), title: 'x' });
  expect((await restarted.bowl()).seq).toBe(91);
});

it('does not move the score or tell fans when saving fails, then carries on', async () => {
  await server.bowl(3);
  const fan = await connect(3);
  const before = server.match.summary();
  vi.spyOn(Ball, 'create').mockRejectedValueOnce(new Error('database down'));
  await expect(server.match.bowl()).rejects.toThrow('database down');
  expect(server.match.summary()).toEqual(before);
  await server.bowl(1);
  await waitFor(() => fan.balls().length === 1);
  expect(seqs(fan.balls())).toEqual([4]);
  fan.ws.close();
});

it('still announces a ball that another copy of the server saved first', async () => {
  await server.bowl(5);
  const fan = await connect(5);
  const twin = new LiveMatch({ id: 'demo', title: 'x', intervalMs: 50 });
  await twin.load();
  await twin.bowl();
  await twin.bowl();
  await server.bowl(2);
  await waitFor(() => fan.balls().length === 4);
  expect(seqs(fan.balls())).toEqual([6, 7, 8, 9]);
  fan.ws.close();
});

it('removes old games but never reuses a ball number', async () => {
  while (server.match.game < 6) await server.bowl(20);
  await vi.waitFor(async () => expect((await getBalls(0))[0].game).toBeGreaterThan(1));
  const balls = await getBalls(0);
  expect(seqs(balls)).toEqual(range(balls[0].seq, server.match.lastSeq));
});

it('sends missed balls first, in order, then live ones', async () => {
  await server.bowl(12);
  const fan = await connect(4);
  await waitFor(() => fan.messages.some((message) => message.type === 'ready'));
  await server.bowl(3);
  await waitFor(() => fan.balls().length === 11);
  expect(seqs(fan.balls())).toEqual(range(5, 15));
  expect(fan.messages.filter((message) => message.type !== 'ball').every((message) => !('seq' in message))).toBe(true);
  fan.ws.close();
});

it('never loses, repeats or reorders a ball for fans who join while balls are flying', async () => {
  await server.bowl(30);
  let bowling = true;
  const bowler = (async () => { while (bowling) await server.match.bowl(); })();
  const fans = await Promise.all(range(1, 40).map((n) => connect(n % 30)));
  await new Promise((resolve) => { setTimeout(resolve, 300); });
  bowling = false;
  await bowler;
  const last = server.match.lastSeq;
  await waitFor(() => fans.every((fan) => fan.balls().at(-1)?.seq === last));
  fans.forEach((fan, i) => expect(seqs(fan.balls())).toEqual(range(((i + 1) % 30) + 1, last)));
  fans.forEach((fan) => fan.ws.close());
});

it('still shows new balls to a fan whose number is ahead of ours', async () => {
  await server.bowl(2);
  const fan = await connect(9999);
  await server.bowl(1);
  await waitFor(() => fan.balls().length === 1);
  expect(fan.balls()[0].seq).toBe(3);
  fan.ws.close();
});

it('adds up reactions and sends them to everyone, a few from each fan at most', async () => {
  const [tapper, other, watcher] = await Promise.all([connect(0), connect(0), connect(0)]);
  const react = (fan, name) => fan.ws.send(JSON.stringify({ type: 'react', name }));
  for (const rubbish of ['nope', 'null', '{"type":"react","name":"constructor"}', '{"type":"ball","seq":999}']) tapper.ws.send(rubbish);
  for (let i = 0; i < 20; i += 1) react(tapper, 'fire');
  react(other, 'fire');
  react(other, 'clap');
  const heard = () => watcher.messages.filter((message) => message.type === 'reactions').map(({ counts }) => counts);
  const total = (name) => heard().reduce((sum, counts) => sum + (counts[name] ?? 0), 0);
  await waitFor(() => total('fire') >= 4 && total('clap') === 1);
  await new Promise((resolve) => { setTimeout(resolve, 600); });
  expect(total('fire')).toBeLessThanOrEqual(7); // 3 from the tapper in each round, never 20
  expect(heard().every((counts) => Object.keys(counts).every((name) => ['fire', 'clap'].includes(name)))).toBe(true);
  expect(watcher.balls()).toHaveLength(0);
  [tapper, other, watcher].forEach((fan) => fan.ws.close());
});

it('refuses a WebSocket for an unknown match or a bad since', async () => {
  await expect(connectFan(`${server.wsUrl}?matchId=nope`)).rejects.toThrow('404');
  await expect(connectFan(`${server.wsUrl}?matchId=demo&since=-3`)).rejects.toThrow('400');
});

it('bowls by itself and reports that the match is moving', async () => {
  await server.stop();
  server = await startTestServer({ autoPlay: true });
  await waitFor(() => server.match.lastSeq > 5);
  await server.api.get('/api/status').expect(200, { databaseUp: true, ballsMoving: true });
});
