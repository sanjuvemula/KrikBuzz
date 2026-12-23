import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PushSubscription } from '../src/models/PushSubscription.js';
import { startTestServer } from './helpers.js';

const sendPush = vi.fn();
let server;
beforeEach(async () => {
  sendPush.mockReset().mockResolvedValue();
  server = await startTestServer({ push: { publicKey: 'public', privateKey: 'private', contact: 'mailto:a@b.co' }, sendPush });
});
afterEach(() => server?.stop());

const endpoint = 'https://fcm.googleapis.com/fcm/send/abc';
const subscribe = (address) => server.api.post('/api/matches/demo/push').send({ endpoint: address, keys: { p256dh: 'p', auth: 'a' } });

it('sends one alert for every wicket until the next match ends', async () => {
  await subscribe(endpoint).expect(201, { lastGame: 2 });
  await subscribe(endpoint).expect(201);
  let wickets = 0;
  while (server.match.game < 3) {
    const ball = await server.match.bowl();
    if (ball.wicket && ball.game <= 2) wickets += 1;
  }
  await server.bowl(100);
  await vi.waitFor(() => expect(sendPush).toHaveBeenCalledTimes(wickets));
  expect(JSON.parse(sendPush.mock.calls[0][1]).title).toMatch(/^Wicket! .+ \d+\/1$/);
});

it('forgets a fan who turned alerts off', async () => {
  sendPush.mockRejectedValue(Object.assign(new Error('gone'), { statusCode: 410 }));
  await subscribe(endpoint).expect(201);
  do await server.match.bowl(); while (!server.match.lastBall.wicket);
  await vi.waitFor(async () => expect(await PushSubscription.countDocuments()).toBe(0));
});

it('only accepts addresses of real push services', async () => {
  for (const bad of ['https://example.com/x', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.com/x', 'https://localhost/x', 'nope']) {
    await subscribe(bad).expect(400);
  }
  await subscribe('https://web.push.apple.com/abc').expect(201);
});
