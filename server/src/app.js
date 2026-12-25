import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import mongoose from 'mongoose';
import { createAuth } from './lib/auth.js';
import { createFirstPage } from './lib/firstPage.js';
import { HttpError } from './lib/httpError.js';
import { authRoutes } from './routes/auth.js';
import { matchRoutes } from './routes/matches.js';

const CLIENT = fileURLToPath(new URL('../../client/dist', import.meta.url));
const STUCK_AFTER_MS = 20_000;

export function createApp({ jwtSecret, matches, hub, bus, llm, push }) {
  const app = express();
  const auth = createAuth(jwtSecret);

  app.set('trust proxy', 1); // Render puts one proxy in front of us
  app.use(helmet({
    contentSecurityPolicy: { directives: { 'connect-src': ["'self'", 'ws:', 'wss:'], 'upgrade-insecure-requests': null } },
  }));
  app.use(cors()); // safe: we use a token header, not cookies
  app.use(express.json({ limit: '10kb' }));

  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

  // For the uptime monitor: is the match really moving?
  app.get('/api/status', (req, res) => {
    const databaseUp = mongoose.connection.readyState === 1;
    const ballsMoving = [...matches.values()]
      .every((match) => match.lastBallAt && Date.now() - match.lastBallAt < STUCK_AFTER_MS);
    res.status(databaseUp && ballsMoving ? 200 : 503).json({ databaseUp, ballsMoving });
  });

  app.use('/api/auth', authRoutes(auth));
  app.use('/api/matches', matchRoutes(auth, { matches, hub, bus, llm }));
  app.get('/api/push-key', (req, res) => res.json({ publicKey: push.enabled ? push.publicKey : null }));
  app.use('/api', () => { throw new HttpError(404, 'No such endpoint'); });

  // The website is served from here too, so the API, WebSocket and pages share one link.
  if (existsSync(CLIENT)) {
    const firstPage = createFirstPage(readFileSync(`${CLIENT}/index.html`, 'utf8'), matches.get('demo'));
    // These files get a new name whenever they change, so browsers may keep them.
    app.use('/assets', express.static(`${CLIENT}/assets`, { immutable: true, maxAge: '1y', fallthrough: false }));
    app.use(express.static(CLIENT, { index: false }));
    app.get('/{*path}', async (req, res) => {
      res.set('Cache-Control', 'no-cache').type('html').send(await firstPage());
    });
  }

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error.status ?? 500;
    if (status >= 500) console.error(error);
    res.status(status).json({ error: status >= 500 ? 'Something went wrong on our side' : error.message });
  });

  return app;
}
