import jwt from 'jsonwebtoken';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { User } from '../src/models/User.js';
import { ADMIN, startTestServer } from './helpers.js';

let server;
beforeAll(async () => { server = await startTestServer(); });
afterAll(() => server?.stop());

const bearer = (token) => ({ Authorization: `Bearer ${token}` });

it('signs up, logs in, and never returns the password', async () => {
  const signup = await server.api.post('/api/auth/signup')
    .send({ email: 'Asha@Test.example', password: 'secret1', name: 'Asha' }).expect(201);
  expect(signup.body).toEqual({
    token: expect.any(String),
    user: { id: expect.any(String), email: 'asha@test.example', name: 'Asha', role: 'fan' },
  });
  const login = await server.api.post('/api/auth/login')
    .send({ email: 'asha@test.example', password: 'secret1' }).expect(200);
  expect(login.body.user).toEqual(signup.body.user);
  const me = await server.api.get('/api/auth/me').set(bearer(login.body.token)).expect(200);
  expect(me.body.user.name).toBe('Asha');
  const saved = await User.findOne({ email: 'asha@test.example' }).select('+passwordHash');
  expect(saved.passwordHash).toMatch(/^\$2b\$10\$/);
});

it('ignores a role sent by the browser', async () => {
  const { body } = await server.api.post('/api/auth/signup')
    .send({ email: 'sneaky@test.example', password: 'secret1', name: 'S', role: 'admin' });
  expect(body.user.role).toBe('fan');
  await server.api.post('/api/matches/demo/simulate').set(bearer(body.token)).expect(403);
});

it('creates only one account when the same email signs up twice at once', async () => {
  const user = { email: 'twice@test.example', password: 'secret1', name: 'T' };
  const replies = await Promise.all([1, 2, 3].map(() => server.api.post('/api/auth/signup').send(user)));
  expect(replies.map((reply) => reply.status).sort()).toEqual([201, 409, 409]);
});

it('refuses bad input, including database operators', async () => {
  const signup = (body) => server.api.post('/api/auth/signup').send(body);
  expect((await signup({ email: 'nope', password: 'secret1', name: 'A' })).status).toBe(400);
  expect((await signup({ email: 'a@b.co', password: '123', name: 'A' })).status).toBe(400);
  expect((await signup({ email: 'a@b.co', password: 'x'.repeat(73), name: 'A' })).status).toBe(400);
  expect((await signup()).status).toBe(400);
  const attack = await server.api.post('/api/auth/login').send({ email: { $ne: null }, password: { $ne: null } });
  expect(attack.status).toBe(400);
});

it('gives the same answer for a wrong password and an unknown email', async () => {
  const wrong = await server.api.post('/api/auth/login').send({ email: ADMIN.email, password: 'nope' });
  const unknown = await server.api.post('/api/auth/login').send({ email: 'ghost@test.example', password: 'nope' });
  expect([wrong.status, unknown.status]).toEqual([401, 401]);
  expect(wrong.body).toEqual(unknown.body);
});

it('slows down password guessing for one email without blocking others', async () => {
  const guess = (email) => server.api.post('/api/auth/login').send({ email, password: 'bad' });
  for (let i = 0; i < 10; i += 1) await guess('target@test.example');
  expect((await guess('target@test.example')).status).toBe(429);
  expect((await guess('other@test.example')).status).toBe(401);
});

it('refuses missing, forged and unsigned tokens', async () => {
  const simulate = (header) => server.api.post('/api/matches/demo/simulate').set(header);
  const { user } = await server.signup();
  const forged = jwt.sign({}, 'another-secret', { subject: user.id });
  const unsigned = jwt.sign({}, '', { subject: user.id, algorithm: 'none' });
  expect((await simulate({})).status).toBe(401);
  expect((await simulate(bearer(forged))).status).toBe(401);
  expect((await simulate(bearer(unsigned))).status).toBe(401);
});

it('uses a changed role straight away, with the same token', async () => {
  const { token, user } = await server.signup();
  await server.api.post('/api/matches/demo/simulate').set(bearer(token)).expect(403);
  await User.updateOne({ _id: user.id }, { role: 'admin' });
  await server.api.post('/api/matches/demo/simulate').set(bearer(token)).expect(200);
  await User.deleteOne({ _id: user.id });
  await server.api.post('/api/matches/demo/simulate').set(bearer(token)).expect(401);
});

it('lets the admin bowl', async () => {
  const { body } = await server.api.post('/api/auth/login').send(ADMIN).expect(200);
  expect(body.user.role).toBe('admin');
  const reply = await server.api.post('/api/matches/demo/simulate').set(bearer(body.token)).send({ balls: 3 }).expect(200);
  expect(reply.body.balls).toHaveLength(3);
  await server.api.post('/api/matches/demo/simulate').set(bearer(body.token)).send({ balls: 500 }).expect(400);
});
