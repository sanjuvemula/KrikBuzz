import { afterEach, beforeEach, expect, it } from 'vitest';
import { hasBlockedWord } from '../src/ai/moderation.js';
import { bearer, connectFan, startFakeAi, startTestServer, waitFor } from './helpers.js';

let server;
let ai;
let fan;
beforeEach(async () => {
  ai = await startFakeAi(({ user }) => ({ block: user.includes('BLOCK-ME') }));
  server = await startTestServer({ ai: ai.settings });
  fan = await server.signup();
});
afterEach(async () => {
  await server?.stop();
  ai.stop();
});

const say = (text, token = fan.token) =>
  server.api.post('/api/matches/demo/chat').set(token ? bearer(token) : {}).send({ text });

it('sends a message to every fan and keeps it', async () => {
  const watchers = await Promise.all([1, 2].map(() => connectFan(`${server.wsUrl}?matchId=demo`)));
  const { body } = await say('  What a shot!  ').expect(201);
  expect(body.message).toMatchObject({ text: 'What a shot!', name: 'Fan', userId: fan.user.id });
  for (const { messages, ws } of watchers) {
    await waitFor(() => messages.some((message) => message.type === 'chat'));
    expect(messages.find((message) => message.type === 'chat')).toEqual({ type: 'chat', message: body.message });
    ws.close();
  }
  expect((await server.api.get('/api/matches/demo/chat')).body.messages).toEqual([body.message]);
});

it('needs a login and a sensible length', async () => {
  expect((await say('hi', null)).status).toBe(401);
  expect((await say('   ')).status).toBe(400);
  expect((await say('x'.repeat(281))).status).toBe(400);
  expect((await say(undefined)).status).toBe(400);
});

it('allows 5 messages in 10 seconds for each fan, even when sent together', async () => {
  const replies = await Promise.all(Array.from({ length: 8 }, (_, i) => say(`message ${i}`)));
  expect(replies.filter((reply) => reply.status === 201)).toHaveLength(5);
  const refused = replies.filter((reply) => reply.status === 429);
  expect(refused).toHaveLength(3);
  expect(Number(refused[0].headers['retry-after'])).toBeGreaterThan(0);
  const other = await server.signup();
  await say('hello', other.token).expect(201);
});

it('blocks abuse found by the word list without asking the AI', async () => {
  const before = ai.requests.length;
  expect((await say('you are a b!tch')).status).toBe(422);
  expect(ai.requests).toHaveLength(before);
  expect((await server.api.get('/api/matches/demo/chat')).body.messages).toEqual([]);
});

it('blocks what the AI flags', async () => {
  expect((await say('BLOCK-ME please')).status).toBe(422);
  await say('Good over').expect(201);
});

it('still chats when the AI is down, slow or talking nonsense', async () => {
  ai.reply = () => ({ status: 500 });
  await say('one').expect(201);
  ai.reply = () => 'not json';
  await say('two').expect(201);
  expect((await say('you bastard')).status).toBe(422);
});

it('asks the other model when the first one is busy', async () => {
  ai.reply = ({ model, user }) => (model === 'big' ? { status: 503 } : { block: user.includes('BLOCK-ME') });
  expect((await say('BLOCK-ME please')).status).toBe(422);
  await say('Good over').expect(201);
  expect(ai.requests.map(({ model }) => model)).toEqual(['big', 'small', 'big', 'small']);
});

it('stops calling the AI for a while after "too many requests"', async () => {
  ai.reply = () => ({ status: 429, headers: { 'retry-after': '30' } });
  await say('one').expect(201);
  const calls = ai.requests.length;
  await say('two').expect(201);
  expect(ai.requests).toHaveLength(calls);
});

it('sees through common tricks but leaves normal cricket talk alone', () => {
  for (const bad of ['fuck', 'FUCKING hell', 'f.u.c.k', 'f u c k off', 'sh1t', 'fuuuuck', 'chutiya', 'tu ch0tiya nahi chutiye hai', 'MADARCHOD', 'kill yourself']) {
    expect(hasBlockedWord(bad), bad).toBe(true);
  }
  for (const fine of ['What a shot!', 'Class innings by Satam', 'Scunthorpe', 'That was a cracking assist', 'Dickson bowls', 'Kohli > everyone',
    '4 4 6 what an over', 'a b c d', 'Shiva hits it', 'Bhosle to Pinto', 'randomly good', 'He is on 45!', 'this is it']) {
    expect(hasBlockedWord(fine), fine).toBe(false);
  }
});

it('refuses an abusive name at signup', async () => {
  await server.api.post('/api/auth/signup').send({ email: 'n@test.example', password: 'secret1', name: 'Chutiya' }).expect(400);
});
