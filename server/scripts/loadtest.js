// Checks the promise "every ball reaches every fan within 1 second".
// Usage: npm run loadtest -- https://your-app.onrender.com 50 60
import { WebSocket } from 'ws';

const [base = 'http://localhost:4000', fanCount = '50', seconds = '60'] = process.argv.slice(2);
const wsUrl = `${base.replace(/^http/, 'ws').replace(/\/$/, '')}/ws?matchId=demo`;
const fans = Array.from({ length: Number(fanCount) }, () => ({ balls: new Map(), order: [], drops: 0 }));
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

function connect(fan, since) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${wsUrl}&since=${since}`);
    fan.ws = ws;
    ws.on('error', reject);
    ws.on('message', (data) => {
      const message = JSON.parse(data);
      if (message.type === 'ready') { fan.ready = true; resolve(); }
      if (message.type !== 'ball') return;
      // Balls sent before "ready" are replayed ones, so their delay is not measured.
      fan.order.push(message.seq);
      fan.balls.set(message.seq, { at: Date.now(), bowledAt: Date.parse(message.bowledAt), live: fan.ready });
    });
  });
}

const { matches } = await (await fetch(`${base}/api/matches`)).json();
const start = matches.find((match) => match.id === 'demo').lastSeq;
await Promise.all(fans.map((fan) => connect(fan, start)));
console.log(`${fans.length} fans connected. Watching for ${seconds} seconds...`);

// Halfway through, 10 fans lose network for 8 seconds and come back with their last seq.
await wait(Number(seconds) * 500);
await Promise.all(fans.slice(0, 10).map(async (fan) => {
  fan.ready = false;
  fan.ws.close();
  await wait(8000);
  await connect(fan, fan.order.at(-1) ?? start);
}));
await wait(Number(seconds) * 500);

const newest = Math.min(...fans.map((fan) => fan.order.at(-1) ?? start));
const expected = newest - start;
const perfect = fans.filter((fan) =>
  fan.order.filter((seq) => seq <= newest).every((seq, i) => seq === start + 1 + i)
  && fan.order.filter((seq) => seq <= newest).length === expected);

const spreads = [];
const delays = [];
for (let seq = start + 1; seq <= newest; seq += 1) {
  const live = fans.map((fan) => fan.balls.get(seq)).filter((ball) => ball?.live);
  if (!live.length) continue;
  const times = live.map((ball) => ball.at);
  spreads.push(Math.max(...times) - Math.min(...times));
  delays.push(...live.map((ball) => ball.at - ball.bowledAt));
}
delays.sort((a, b) => a - b);
const slowest = delays.at(-1);
console.log({
  ballsBowled: expected,
  fansWithEveryBallInOrder: `${perfect.length}/${fans.length}`,
  reconnectedFansOk: `${fans.slice(0, 10).filter((fan) => perfect.includes(fan)).length}/${Math.min(10, fans.length)}`,
  medianDelayMs: delays[Math.floor(delays.length / 2)],
  slowestDelayMs: slowest, // from bowling to arrival; needs both clocks to be right
  biggestGapBetweenFansMs: Math.max(...spreads), // does not depend on clocks
});
fans.forEach((fan) => fan.ws.close());
const passed = expected > 0 && perfect.length === fans.length && slowest < 1000;
console.log(passed ? 'PASSED' : 'FAILED');
process.exit(passed ? 0 : 1);
