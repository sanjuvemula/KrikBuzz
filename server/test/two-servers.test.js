import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bearer, connectFan, range, waitFor } from './helpers.js';

// Runs two real server processes that share one database and one Redis.
const { MONGODB_TEST_URL, REDIS_TEST_URL } = process.env;
const ENTRY = fileURLToPath(new URL('../src/index.js', import.meta.url));
const PORTS = [4701, 4702];
const url = (port) => `http://localhost:${port}`;

async function startProcess(port) {
  const child = spawn(process.execPath, [ENTRY], {
    env: { ...process.env, PORT: port, MONGODB_URI: MONGODB_TEST_URL, REDIS_URL: REDIS_TEST_URL, JWT_SECRET: 'shared', BALL_INTERVAL_MS: 200, AI_API_KEY: '' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve) => { child.stdout.once('data', resolve); });
  return child;
}

describe.skipIf(!MONGODB_TEST_URL || !REDIS_TEST_URL)('two servers', () => {
  const servers = [];
  beforeAll(async () => {
    await mongoose.connect(MONGODB_TEST_URL);
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    for (const port of PORTS) servers.push(await startProcess(port));
  });
  afterAll(() => servers.forEach((server) => server.kill('SIGKILL')));

  const post = (port, path, body, token) => fetch(`${url(port)}/api${path}`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', ...(token && bearer(token)) },
  });
  const connect = (port) => connectFan(`ws://localhost:${port}/ws?matchId=demo&since=0`);

  it('shows the same match at normal speed on both, shares chat and limits, and survives losing one', async () => {
    const fans = await Promise.all(PORTS.map(connect));
    const firstBall = Date.now();
    await waitFor(() => fans.every((fan) => fan.balls().length >= 20), 15_000);
    expect(Date.now() - firstBall).toBeGreaterThan(2000); // two servers must not bowl twice as fast

    const signup = await post(PORTS[0], '/auth/signup', { email: `two${Date.now()}@test.example`, password: 'secret1', name: 'Two' });
    const { token } = await signup.json();
    const replies = [];
    for (let i = 0; i < 6; i += 1) replies.push((await post(PORTS[i % 2], '/matches/demo/chat', { text: `hello ${i}` }, token)).status);
    expect(replies).toEqual([201, 201, 201, 201, 201, 429]);
    await waitFor(() => fans.every((fan) => fan.messages.filter((message) => message.type === 'chat').length === 5));
    await waitFor(() => fans.every((fan) => fan.messages.some((message) => message.type === 'fans' && message.count === 2)));

    servers[0].kill('SIGKILL');
    const seen = fans[1].balls().length;
    await waitFor(() => fans[1].balls().length > seen + 10, 10_000);

    const rejoined = await connect(PORTS[1]);
    await waitFor(() => rejoined.balls().length > 30);
    for (const fan of [...fans, rejoined]) {
      const seqs = fan.balls().map((ball) => ball.seq);
      expect(seqs).toEqual(range(1, seqs.length));
    }
    const text = (fan) => fan.balls().slice(0, 15).map((ball) => ball.striker + ball.batRuns + ball.commentary.text);
    expect(text(fans[0])).toEqual(text(fans[1]));
  }, 40_000);
});
