import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { askTheMatch } from '../ai/ask.js';
import { isMessageAllowed } from '../ai/moderation.js';
import { HttpError, parseBody } from '../lib/httpError.js';
import { parseSince } from '../lib/parseSince.js';
import { ballsAfter } from '../models/Ball.js';
import { ChatMessage, publicMessage } from '../models/ChatMessage.js';
import { Prediction, publicPrediction } from '../models/Prediction.js';
import { PushSubscription } from '../models/PushSubscription.js';
import { Summary } from '../models/Summary.js';
import { BUCKETS, getLeaderboard, placePrediction } from '../services/predictions.js';
import { isPushAddress } from '../services/push.js';
import { OVERS_PER_INNINGS } from '../../../shared/scoring.js';

const CHAT_LIMIT = 5;
const CHAT_WINDOW_MS = 10_000;

const simulateBody = z.object({ balls: z.number().int().min(1).max(6).default(1) });
const predictionBody = z.object({
  innings: z.number().int().min(1).max(2),
  over: z.number().int().min(1).max(OVERS_PER_INNINGS),
  bucket: z.enum(BUCKETS, `Choose ${BUCKETS.join(', ')}`),
  game: z.number().int().min(1).optional(),
});
const chatBody = z.object({ text: z.string().trim().min(1, 'Write a message first').max(280, 'Keep it under 280 characters') });
const askBody = z.object({ question: z.string().trim().min(1, 'Ask a question first').max(200, 'Keep it under 200 characters') });
const pushBody = z.object({
  endpoint: z.string().max(1000).refine(isPushAddress, 'Unknown push service'),
  keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
});

export function matchRoutes({ requireUser, requireAdmin, findUser }, { matches, hub, bus, llm }) {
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
    const { balls: wanted } = parseBody(simulateBody, req.body);
    const balls = [];
    for (let i = 0; i < wanted; i += 1) balls.push(await req.match.bowl());
    res.json({ balls });
  });

  router.post('/:id/predictions', requireUser, async (req, res) => {
    const prediction = await placePrediction(req.match, req.user, parseBody(predictionBody, req.body));
    res.status(201).json({ prediction: publicPrediction(prediction) });
  });

  router.get('/:id/predictions/me', requireUser, async (req, res) => {
    const mine = await Prediction.find({ userId: req.user._id, matchId: req.match.id })
      .sort({ createdAt: -1 }).limit(20).lean();
    res.json({ predictions: mine.map(publicPrediction) });
  });

  router.get('/:id/leaderboard', async (req, res) => {
    res.json({ leaderboard: await getLeaderboard(req.match.id) });
  });

  router.get('/:id/chat', async (req, res) => {
    const newest = await ChatMessage.find({ matchId: req.match.id }).sort({ createdAt: -1 }).limit(50).lean();
    res.json({ messages: newest.reverse().map(publicMessage) });
  });

  // The cheap checks come first, so spam never reaches the AI.
  router.post('/:id/chat', requireUser, async (req, res) => {
    const { text } = parseBody(chatBody, req.body);
    const waitMs = await bus.takeSlot(`chat:${req.match.id}:${req.user._id}`, CHAT_LIMIT, CHAT_WINDOW_MS);
    if (waitMs > 0) {
      const seconds = Math.ceil(waitMs / 1000);
      res.set('Retry-After', String(seconds));
      throw new HttpError(429, `You can send ${CHAT_LIMIT} messages in 10 seconds. Try again in ${seconds} s`);
    }
    if (!await isMessageAllowed(llm, text)) {
      throw new HttpError(422, 'That message looks abusive, so it was not sent. Keep it about the cricket');
    }
    const saved = await ChatMessage.create({ matchId: req.match.id, userId: req.user._id, name: req.user.name, text });
    const message = publicMessage(saved);
    hub.tellEveryone(req.match.id, { type: 'chat', message });
    res.status(201).json({ message });
  });

  // Open to everyone, but limited, because each question can cost an AI call.
  const slowDownQuestions = rateLimit({
    windowMs: 60_000,
    limit: 20,
    keyGenerator: (req) => (req.user ? `ask:${req.user._id}` : `ask:${req.ip}`),
    validate: { keyGeneratorIpFallback: false },
    handler: (req, res) => res.status(429).json({ error: 'That is a lot of questions. Try again in a minute' }),
  });
  router.post('/:id/ask', findUser, slowDownQuestions, async (req, res) => {
    const { question } = parseBody(askBody, req.body);
    res.json(await askTheMatch(llm, req.match, question));
  });

  router.get('/:id/summaries', async (req, res) => {
    const summaries = await Summary.find({ matchId: req.match.id }).sort({ game: -1, innings: -1 }).limit(4)
      .select('-_id -createdAt').lean();
    res.json({ summaries });
  });

  // Wicket alerts last for this match and the next one, because this match never ends.
  router.post('/:id/push', async (req, res) => {
    const { endpoint, keys } = parseBody(pushBody, req.body);
    const lastGame = req.match.game + 1;
    await PushSubscription.updateOne(
      { endpoint }, { $set: { keys, matchId: req.match.id, lastGame, createdAt: new Date() } }, { upsert: true },
    );
    res.status(201).json({ lastGame });
  });

  return router;
}
