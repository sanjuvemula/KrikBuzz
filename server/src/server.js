import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import mongoose from 'mongoose';
import { createBudget } from './ai/budget.js';
import { createCommentary } from './ai/commentary.js';
import { createLlm } from './ai/llm.js';
import { writeSummary } from './ai/summary.js';
import { createApp } from './app.js';
import { seedUsers } from './lib/seedUsers.js';
import { createBus } from './live/bus.js';
import { Hub } from './live/hub.js';
import { LiveMatch } from './live/LiveMatch.js';
import { Ball } from './models/Ball.js';
import { getLeaderboard, scorePredictions } from './services/predictions.js';
import { createPush } from './services/push.js';

const LINES = JSON.parse(readFileSync(new URL('./ai/lines.json', import.meta.url), 'utf8'));

// Starts everything and returns a function that stops it cleanly.
export async function startServer({
  port, mongoUri, jwtSecret, redisUrl, ballIntervalMs, ai = {}, push: pushKeys = {}, testUsers = [], autoPlay = true, random, sendPush, starterLines = LINES,
}) {
  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 10_000, socketTimeoutMS: 45_000 });
  await Promise.all(Object.values(mongoose.models).map((model) => model.init())); // wait for the indexes
  await seedUsers(testUsers);

  const bus = await createBus(redisUrl);
  const llm = createLlm(ai);
  const push = createPush(pushKeys, sendPush);
  const budget = createBudget(ai.dailyBudget ?? 400);
  const isWatched = () => hub.fanCount('demo') > 0;
  const commentary = await createCommentary(llm, { starterLines, isWatched, budget });

  const demo = new LiveMatch({
    id: 'demo', title: 'Krikbuzz Premier T10', intervalMs: ballIntervalMs, random, comment: commentary.comment,
  });
  const matches = new Map([[demo.id, demo]]);
  const hub = new Hub(matches, bus);

  demo.onBall = (ball, from) => {
    hub.broadcastBall(ball);
    if (from !== 'bus') bus.send('ball', ball);
    // Only the server that bowled the ball does the slower work, and nobody waits for it.
    if (from === 'me') afterBall(ball).catch((error) => console.error('After ball:', error.message));
  };

  async function afterBall(ball) {
    const tell = (message) => hub.tellEveryone(demo.id, message);
    const jobs = [
      commentary.improve(ball, demo.innings.at(-1)).then(async (better) => {
        if (!better) return;
        await Ball.updateOne({ matchId: ball.matchId, seq: ball.seq }, { commentary: better });
        tell({ type: 'commentary', ballSeq: ball.seq, commentary: better });
      }),
    ];
    if (demo.hasOverEnded(ball)) {
      jobs.push(scorePredictions(demo).then(async (changed) => {
        if (changed) tell({ type: 'leaderboard', leaderboard: await getLeaderboard(demo.id, 20) });
      }));
    }
    if (ball.inningsEnd) jobs.push(writeSummary(llm, ball, { useAi: llm.enabled && isWatched() && budget.spend() }).then((summary) => tell({ type: 'summary', summary })));
    if (ball.wicket) jobs.push(push.announceWicket(ball));
    for (const { reason } of await Promise.allSettled(jobs)) if (reason) console.warn('After ball:', reason.message);
  }

  await bus.onMessage(({ from, kind, data }) => {
    if (kind === 'ball') demo.receive({ ...data, bowledAt: new Date(data.bowledAt) }).catch(() => {});
    if (kind === 'message') hub.broadcast(data.matchId, data.message);
    if (kind === 'fans') hub.rememberOtherCount(from, data);
  });

  const httpServer = createServer(createApp({ jwtSecret, matches, hub, bus, llm, push }));
  httpServer.on('upgrade', (request, socket, head) => hub.handleUpgrade(request, socket, head));

  if (autoPlay) await demo.start();
  else await demo.load();
  await new Promise((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(port, resolve);
  });

  async function stop() {
    await demo.stop();
    hub.close();
    httpServer.closeAllConnections();
    await new Promise((resolve) => { httpServer.close(resolve); });
    await bus.close();
    await mongoose.disconnect();
  }
  return { port: httpServer.address().port, match: demo, hub, stop };
}
