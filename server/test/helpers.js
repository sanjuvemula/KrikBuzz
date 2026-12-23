import { once } from 'node:events';
import { createServer } from 'node:http';
import mongoose from 'mongoose';
import supertest from 'supertest';
import { WebSocket } from 'ws';
import { startServer } from '../src/server.js';

export const ADMIN = { email: 'admin@test.example', password: 'admin-pass', name: 'Admin', role: 'admin' };

// Starts the real server on a free port with an empty database.
// The match only moves when a test calls match.bowl(), unless autoPlay is true.
export async function startTestServer(options = {}) {
  let mongoUri = process.env.MONGODB_TEST_URL;
  let memory;
  if (!mongoUri) {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    memory = await MongoMemoryServer.create();
    mongoUri = memory.getUri('krikbuzz-test');
  }
  await mongoose.connect(mongoUri);
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();

  const settings = {
    port: 0, mongoUri, jwtSecret: 'test-secret', ballIntervalMs: 50, testUsers: [ADMIN], autoPlay: false, ...options,
  };
  const server = await startServer(settings);
  const api = supertest(`http://localhost:${server.port}`);
  return {
    ...server,
    settings,
    api,
    wsUrl: `ws://localhost:${server.port}/ws`,
    async signup(email = `fan${Math.random()}@test.example`) {
      const { body } = await api.post('/api/auth/signup').send({ email, password: 'secret1', name: 'Fan' });
      return body;
    },
    async bowl(count) {
      for (let i = 0; i < count; i += 1) await server.match.bowl();
    },
    async stop() {
      await server.stop();
      await memory?.stop();
    },
  };
}

// A test fan: collects every message it receives.
export async function connectFan(url) {
  const ws = new WebSocket(url);
  const messages = [];
  ws.on('message', (data) => messages.push(JSON.parse(data)));
  await once(ws, 'open');
  return { ws, messages, balls: () => messages.filter((message) => message.type === 'ball') };
}

export async function waitFor(check, ms = 5000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error('Waited too long');
    await new Promise((resolve) => { setTimeout(resolve, 5); });
  }
}

export const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

export const bearer = (token) => ({ Authorization: `Bearer ${token}` });

// Stands in for the AI service. `reply` gets each request and returns what the AI "says".
export async function startFakeAi(reply) {
  const requests = [];
  const ai = { reply, requests };
  const http = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const { messages, model } = JSON.parse(body);
    const request = { system: messages[0].content, user: messages[1].content, model };
    requests.push(request);
    const answer = await ai.reply(request);
    if (answer?.status) return res.writeHead(answer.status, answer.headers).end('{}');
    const content = typeof answer === 'string' ? answer : JSON.stringify(answer);
    return res.end(JSON.stringify({ choices: [{ message: { content } }] }));
  });
  http.listen(0);
  await once(http, 'listening');
  ai.settings = { baseUrl: `http://localhost:${http.address().port}`, apiKey: 'test', model: 'small', smartModel: 'big' };
  ai.stop = () => { http.closeAllConnections(); http.close(); };
  return ai;
}
