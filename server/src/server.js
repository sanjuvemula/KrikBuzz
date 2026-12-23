import { createServer } from 'node:http';
import mongoose from 'mongoose';
import { createApp } from './app.js';
import { seedUsers } from './lib/seedUsers.js';
import { Hub } from './live/hub.js';
import { LiveMatch } from './live/LiveMatch.js';
import { Ball } from './models/Ball.js';
import { User } from './models/User.js';

// Starts everything and returns a function that stops it cleanly.
export async function startServer({ port, mongoUri, jwtSecret, ballIntervalMs, testUsers = [], autoPlay = true, random }) {
  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 10_000, socketTimeoutMS: 45_000 });
  await Promise.all([Ball.init(), User.init()]); // wait for the unique indexes
  await seedUsers(testUsers);

  const demo = new LiveMatch({ id: 'demo', title: 'Krikbuzz Premier T10', intervalMs: ballIntervalMs, random });
  const matches = new Map([[demo.id, demo]]);
  const hub = new Hub(matches);
  demo.onBall = (ball) => hub.broadcastBall(ball);

  const httpServer = createServer(createApp({ jwtSecret, matches }));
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
    await mongoose.disconnect();
  }
  return { port: httpServer.address().port, match: demo, hub, stop };
}
