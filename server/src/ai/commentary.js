import { Phrases } from '../models/Phrases.js';
import { describeBall } from '../../../shared/describe.js';
import { hasRealPlayer, numbersIn } from './checks.js';

const ENOUGH_LINES = 12;
const ASK_AGAIN_AFTER_MS = 60_000;

// A line depends only on the ball, so balls of the same kind can share lines. The AI is
// asked once for each kind of ball, not once for each ball: the match bowls about 34,000
// balls a day, far more than any free AI plan allows.
export function kindOfBall(ball) {
  if (ball.wicket) return `${ball.wicket.kind}, ${ball.length}`;
  if (ball.extraType === 'noball') return ball.batRuns ? 'no-ball hit for four' : 'no-ball';
  if (ball.extraType === 'wide') return ball.extraRuns > 1 ? 'wide that runs to the boundary' : 'wide';
  if (ball.extraType) return ball.extraType === 'bye' ? 'single bye' : 'single leg bye';
  const runs = { 0: 'no run', 1: 'single', 2: 'two runs', 3: 'three runs', 4: 'four', 6: 'six' }[ball.batRuns];
  return `${runs}, ${ball.length}`;
}

// The AI writes {batter} and we put the real name in, so it can never name the wrong player.
export function slotsFor(ball) {
  const slots = { batter: ball.striker, bowler: ball.bowler };
  if (ball.wicket?.fielder) slots.fielder = ball.wicket.fielder;
  if (ball.zone) slots.zone = ball.zone;
  return slots;
}

const fill = (line, slots) => line.replace(/\{(\w+)\}/g, (_, slot) => slots[slot]);

const OUT_WORDS = /\b(wicket|dismiss\w*|stumped|lbw|caught|gone|departs?|walks? back)\b/i;
const BIG_WORDS = /\b(boundary|maximum|rope)\b/i;

// Checks one line from the AI. Anything the ball does not prove is thrown away.
export function isSafeLine(line, kind, slotNames) {
  if (typeof line !== 'string' || line.length < 15 || line.length > 140) return false;
  const used = [...line.matchAll(/\{([^}]*)\}/g)].map(([, slot]) => slot);
  if (!used.length || used.some((slot) => !slotNames.includes(slot))) return false;

  const text = line.replace(/\{\w+\}/g, 'x');
  if (/[{}<>]/.test(text) || hasRealPlayer(text)) return false;
  // A capital letter inside a sentence is probably an invented name.
  if (/[^.!?\s"']\s+["']?[A-Z]/.test(text.replace(/\bLBW\b/g, 'lbw'))) return false;
  const allowed = numbersIn(kind);
  if (numbersIn(text).some((number) => !allowed.includes(number))) return false;
  const isOut = /^(caught|bowled|lbw|run out|stumped)/.test(kind);
  if (!isOut && OUT_WORDS.test(text)) return false;
  return isOut || /four|six|boundary/.test(kind) ? true : !BIG_WORDS.test(text);
}

export const COMMENTARY_PROMPT = `You write live cricket commentary. You are told one kind of delivery.
Write 6 different lines, each one short sentence of at most 16 words, lively but plain.
Use the placeholders you are given, exactly as written, instead of names or places. Every line needs {batter} or {bowler}.
Say only what the delivery proves. Never mention the score, the over, records, milestones, the crowd, the weather, or any number except the runs in the delivery itself. Never invent a name.
Answer with JSON: {"lines": ["...", "..."]}`;

export async function createCommentary(llm) {
  const book = new Map((await Phrases.find().lean()).map(({ kind, lines }) => [kind, lines]));
  const askedAt = new Map();
  let lastLine = '';

  function pickLine(ball) {
    const lines = book.get(kindOfBall(ball)) ?? [];
    const choices = lines.length > 1 ? lines.filter((line) => line !== lastLine) : lines;
    const line = choices[Math.floor(Math.random() * choices.length)];
    if (!line) return null;
    lastLine = line;
    return { text: fill(line, slotsFor(ball)), source: 'ai' };
  }

  // Never waits. Uses a line the AI wrote earlier, or a plain one made from the ball.
  const comment = (ball) => pickLine(ball) ?? { text: describeBall(ball), source: 'auto' };

  // Runs after the ball has gone out. Asks the AI for more lines if this kind has few.
  // Returns a better line if the ball went out with a plain one.
  async function improve(ball) {
    const kind = kindOfBall(ball);
    const have = book.get(kind) ?? [];
    const askedRecently = Date.now() - (askedAt.get(kind) ?? 0) < ASK_AGAIN_AFTER_MS;
    if (!llm.enabled || have.length >= ENOUGH_LINES || askedRecently) return null;
    askedAt.set(kind, Date.now());

    const slotNames = Object.keys(slotsFor(ball));
    const reply = await llm.askJson({
      system: COMMENTARY_PROMPT,
      user: `Delivery: ${kind}\nPlaceholders: ${slotNames.map((slot) => `{${slot}}`).join(' ')}`,
      timeoutMs: 15_000,
      maxTokens: 900,
    });
    const fresh = (Array.isArray(reply.lines) ? reply.lines : [])
      .filter((line) => isSafeLine(line, kind, slotNames) && !have.includes(line));
    if (!fresh.length) return null;
    book.set(kind, [...have, ...fresh].slice(0, ENOUGH_LINES));
    await Phrases.updateOne({ kind }, { $set: { lines: book.get(kind) } }, { upsert: true });
    return ball.commentary?.source === 'auto' ? pickLine(ball) : null;
  }

  return { comment, improve };
}
