import { Router } from 'express';
import { z } from 'zod';
import { ballsAfter } from '../models/Ball.js';
import { HttpError, parseBody } from '../lib/httpError.js';
import { parseSince } from '../lib/parseSince.js';

const simulateBody = z.object({ balls: z.number().int().min(1).max(6).default(1) });

export function matchRoutes({ requireUser, requireAdmin }, matches) {
  const router = Router();

  router.param('id', (req, res, next, id) => {
    req.match = matches.get(id);
    next(req.match ? undefined : new HttpError(404, 'No such match'));
  });

  router.get('/', (req, res) => {
    res.json({ matches: [...matches.values()].map((match) => match.summary()) });
  });

  router.get('/:id', (req, res) => res.json({ match: req.match.summary() }));

  router.get('/:id/balls', async (req, res) => {
    const since = parseSince(req.query.since);
    if (since === null) throw new HttpError(400, 'since must be a whole number, 0 or more');
    res.json({ balls: await ballsAfter(req.match.id, since) });
  });

  // Bowls extra balls right now. They join the same line as the automatic ones.
  router.post('/:id/simulate', requireUser, requireAdmin, async (req, res) => {
    const { balls: count } = parseBody(simulateBody, req.body);
    const balls = [];
    for (let i = 0; i < count; i += 1) balls.push(await req.match.bowl());
    res.json({ balls });
  });

  return router;
}
