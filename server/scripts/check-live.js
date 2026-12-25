// Walks through the whole contract on a running server, the way a judge would.
// Usage: npm run check:live -- https://your-app.onrender.com
// It makes one "Link check" account and leaves a few test messages in the chat for a day.
import { WebSocket } from 'ws';
import { buildInnings } from '../../shared/scoring.js';

const base = (process.argv[2] ?? 'http://localhost:4000').replace(/\/$/, '');
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
let problems = 0;

function check(name, good, detail = '') {
  if (!good) problems += 1;
  console.log(`${good ? 'ok      ' : 'PROBLEM '}${name}${detail === '' ? '' : `: ${detail}`}`);
}

async function call(path, { body, token } = {}) {
  const response = await fetch(`${base}/api${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(90_000), // a sleeping free server needs about a minute
  });
  return { status: response.status, data: await response.json().catch(() => null) };
}

async function connect(since) {
  const ws = new WebSocket(`${base.replace(/^http/, 'ws')}/ws?matchId=demo&since=${since}`);
  const fan = { ws, messages: [], seqs: [], liveGaps: [] };
  let lastAt = null;
  ws.on('message', (data) => {
    const message = JSON.parse(data);
    fan.messages.push(message);
    if (message.type !== 'ball') return;
    fan.seqs.push(message.seq);
    if (fan.messages.some(({ type }) => type === 'ready')) {
      if (lastAt) fan.liveGaps.push(Date.now() - lastAt);
      lastAt = Date.now();
    }
  });
  await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
  return fan;
}

async function until(test, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const result = await test();
    if (result) return result;
    await wait(500);
  }
  return null;
}

const isUnbroken = (seqs) => seqs.every((seq, i) => i === 0 || seq === seqs[i - 1] + 1);
const newestBalls = async () => (await call('/matches/demo/balls?since=0')).data.balls;
const runsOf = (balls) => balls.reduce((sum, ball) => sum + ball.batRuns + ball.extraRuns, 0);

async function checkAccounts() {
  const person = { email: `check${Date.now()}@krikbuzz.example`, password: 'link-check-1', name: 'Link check' };
  const signup = await call('/auth/signup', { body: { ...person, role: 'admin' } });
  check('sign up', Boolean(signup.data?.token && signup.data.user), signup.status);
  check('sign up cannot make an admin', signup.data?.user?.role === 'fan', signup.data?.user?.role);
  const login = await call('/auth/login', { body: person });
  check('log in', Boolean(login.data?.token && login.data.user), login.status);
  const wrong = await call('/auth/login', { body: { ...person, password: 'wrong-one' } });
  check('wrong password is refused', wrong.status === 401, wrong.status);
  const { token } = login.data;
  const codes = [await call('/matches/demo/simulate', { body: {} }), await call('/matches/demo/simulate', { body: {}, token })];
  check('simulate is admin only', codes[0].status === 401 && codes[1].status === 403, codes.map(({ status }) => status).join(', '));
  return token;
}

async function checkFeed() {
  const balls = await newestBalls();
  check('stored balls have no gaps', balls.length > 0 && isUnbroken(balls.map(({ seq }) => seq)), `${balls.length} balls`);
  const game = balls.filter((ball) => ball.game === balls.at(-1).game);
  const now = buildInnings(game).at(-1);
  const { score } = balls.at(-1);
  check('score matches a recount', now.runs === score.runs && now.wickets === score.wickets, `${score.runs}/${score.wickets} (${score.overs})`);
  check('every ball has commentary', balls.every((ball) => ball.commentary?.text));

  const since = Math.max(0, balls.at(-1).seq - 5); // a new match may have fewer than 5 balls
  const fan = await connect(since);
  await wait(9000);
  const lastSeen = fan.seqs.at(-1);
  fan.ws.close();
  check('WebSocket replays, then goes live', fan.seqs[0] === since + 1 && isUnbroken(fan.seqs) && fan.liveGaps.length > 0, `${fan.seqs.length} balls`);
  check('a ball at least every 3 s', Math.max(...fan.liveGaps) <= 3000, `slowest ${Math.max(...fan.liveGaps)} ms`);
  await wait(6000);
  const back = await connect(lastSeen);
  await until(() => back.messages.some(({ type }) => type === 'ready'), 5000);
  check('a reconnecting fan gets what they missed', back.seqs.length >= 2 && back.seqs[0] === lastSeen + 1 && isUnbroken(back.seqs), `${back.seqs.length} missed`);
  back.ws.close();
}

async function checkPredictions(token) {
  const predict = (place, bucket = '6-10') => call('/matches/demo/predictions', { token, body: { ...place, bucket } });
  const { data } = await call('/matches/demo');
  const { innings, over } = data.match.nextOver;
  const first = await predict(data.match.nextOver);
  check('predict the next over', first.status === 201, `innings ${innings}, over ${over}`);
  check('a second prediction is refused', (await predict(data.match.nextOver, '0-5')).status === 409);
  check('a wrong bucket is refused', (await predict(data.match.nextOver, '7')).status === 400);
  const { innings: nowInnings, over: nowOver, game } = (await newestBalls()).at(-1);
  check('an over that has started is locked', (await predict({ game, innings: nowInnings, over: nowOver })).status === 409);

  const scored = await until(async () => {
    const { data: mine } = await call('/matches/demo/predictions/me', { token });
    return mine.predictions.find((one) => one.points !== null);
  }, 60_000);
  const place = data.match.nextOver;
  const runs = runsOf((await newestBalls()).filter((ball) => ball.game === place.game && ball.innings === place.innings && ball.over === place.over));
  check('points are right after the over', scored?.runs === runs && scored.points === (runs >= 6 && runs <= 10 ? 10 : 3), `${runs} runs, ${scored?.points} points`);
  const { data: board } = await call('/matches/demo/leaderboard');
  check('leaderboard', Array.isArray(board.leaderboard) && board.leaderboard.length > 0, `${board.leaderboard?.length} fans`);
}

async function checkChat(token) {
  const say = (text) => call('/matches/demo/chat', { token, body: { text } });
  const { data } = await call('/matches/demo');
  const fan = await connect(data.match.lastSeq);
  const hello = await say('Link check: hello');
  const heard = await until(() => fan.messages.some((one) => one.type === 'chat' && one.message.id === hello.data.message?.id), 3000);
  check('chat reaches other fans live', hello.status === 201 && Boolean(heard));
  const abuse = await say('you are a bastard');
  check('abuse is blocked', abuse.status === 422, abuse.status);
  const rest = await Promise.all([1, 2, 3, 4].map((n) => say(`Link check ${n}`)));
  const codes = rest.map(({ status }) => status);
  check('the sixth message in 10 s is refused', codes.filter((code) => code === 429).length === 1, codes.join(', '));
  fan.ws.close();
}

async function checkAsk(token) {
  const ask = async (question) => (await call('/matches/demo/ask', { token, body: { question } })).data.answer ?? '';
  // The match moves while we ask, so the answer may match the score just before or after.
  const best = async () => {
    const balls = await newestBalls();
    const batters = buildInnings(balls.filter((ball) => ball.game === balls.at(-1).game)).flatMap((one) => one.batters);
    return String(Math.max(...batters.map(({ runs }) => runs)));
  };
  const before = await best();
  const answer = await ask('Who is the top scorer?');
  const after = await best();
  check('top scorer comes from the balls', [before, after].some((runs) => (runs === '0' ? /nobody/i : new RegExp(`\\b${runs}\\b`)).test(answer)), answer);
  const refused = await ask('Who won the 2011 World Cup?');
  check('refuses what the data cannot answer', /can only answer/.test(refused) && !/\d/.test(refused));

  const usesAi = (await newestBalls()).some((ball) => ball.commentary?.source === 'ai');
  console.log(`${usesAi ? 'ok      ' : 'NOTE    '}AI commentary: ${usesAi ? 'on' : 'no AI lines yet. Check AI_API_KEY'}`);
}

const health = await call('/health');
check('health', health.status === 200 && JSON.stringify(health.data) === '{"status":"ok"}');
const matches = await call('/matches');
check('matches include demo', Boolean(matches.data?.matches?.some(({ id }) => id === 'demo')));
const token = await checkAccounts();
// These don't touch each other, so they run together. The whole check takes about a minute.
const parts = await Promise.allSettled([checkFeed(), checkPredictions(token), checkChat(token), checkAsk(token)]);
for (const { reason } of parts) if (reason) check('finished without errors', false, reason.message);

console.log(problems ? `\n${problems} to fix.` : '\nEverything works.');
process.exit(problems ? 1 : 0);
