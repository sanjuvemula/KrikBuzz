import { Phrases } from '../models/Phrases.js';
import { describeBall } from '../../../shared/describe.js';
import { hasRealPlayer, numbersIn } from './checks.js';
import { momentOf } from './moment.js';

export const ENOUGH_LINES = 12;
const ASK_AGAIN_AFTER_MS = 60_000;
const BIG_BALL_GAP_MS = 5000;
const QUIET_BALL_GAP_MS = 15_000;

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

// Cricket says "through cover", not "through the cover", but "the cover boundary" is right.
const fill = (line, slots) => line
  .replace(/\bthe \{zone\}(?! (boundary|fence|rope|fielder))/gi, '{zone}')
  .replace(/\{(\w+)\}/g, (_, slot) => slots[slot]);

const OUT_WORDS = /\b(wicket|dismiss\w*|stumped|lbw|caught|gone|departs?|walks? back)\b/i;
const BIG_WORDS = /\b(boundary|maximum|rope)\b/i;

// Checks one line from the AI. Anything the ball does not prove is thrown away.
export function isSafeLine(line, kind, slotNames) {
  if (typeof line !== 'string' || line.length < 15 || line.length > 140) return false;
  const used = [...line.matchAll(/\{([^}]*)\}/g)].map(([, slot]) => slot);
  if (!used.length || used.some((slot) => !slotNames.includes(slot))) return false;

  const text = line.replace(/\{\w+\}/g, 'x');
  if (/[{}<>]/.test(text) || hasRealPlayer(text)) return false;
  if (/\bthe \{(batter|bowler|fielder|team)\}/i.test(line)) return false; // "the Dhruv Satam"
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

const LIVE_PROMPT = `You write live cricket commentary for fans who are watching right now. You get one ball and one true fact about the match at that moment.
Write one sentence of at most 25 words, lively but plain. Say what happened on this ball and work the fact in, in your own words.
Use the placeholders you are given, exactly as written, instead of names, places, scores and counts. The line needs {batter} or {bowler}.
Say only what the ball and the fact prove. Never write a number yourself, except the runs in the delivery. Never mention records, milestones, the crowd or the weather. Never invent a name.
Answer with JSON: {"line": "..."}`;

// How the blanks will read, so that the AI doesn't write "{needed} runs". The numbers are made up.
const BLANKS_READ_LIKE = {
  score: '60/2', overs: '7.3', needed: '20 runs from 15 balls', innings: '18 off 11 balls', wickets: '2 wickets', result: 'Delhi Dynamos won by 9 runs',
};

export async function askForLiveLine(llm, ball, moment) {
  const kind = kindOfBall(ball);
  const slots = { ...slotsFor(ball), ...moment.slots };
  const examples = Object.keys(slots).filter((name) => BLANKS_READ_LIKE[name]).map((name) => `{${name}} will read like "${BLANKS_READ_LIKE[name]}".`);
  const { line } = await llm.askJson({
    system: LIVE_PROMPT,
    user: [`Delivery: ${kind}`, `Fact: ${moment.fact}`, `Placeholders: ${listSlots(Object.keys(slots))}`, ...examples].join('\n'),
    timeoutMs: 5000,
    maxTokens: 200,
  });
  return isSafeLine(line, kind, Object.keys(slots)) ? { text: fill(line, slots), source: 'live' } : null;
}

// Commentary comes from two places:
// 1. A book of lines the AI wrote earlier for each kind of ball. It ships with the code
//    (lines.json), so there is AI commentary even with no key or no quota left.
// 2. While fans are watching, fresh lines about the exact ball, as often as the budget allows.
export async function createCommentary(llm, { starterLines = {}, isWatched = () => false, budget } = {}) {
  const book = new Map(Object.entries(starterLines));
  for (const { kind, lines } of await Phrases.find().lean()) {
    if (lines.length >= (book.get(kind)?.length ?? 0)) book.set(kind, lines);
  }
  const askedAt = new Map();
  let lastLine = '';
  let lastBall = null;
  let lastLiveAt = 0;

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

  // Runs after the ball has gone out. Returns a better line, or null to keep the first one.
  // `innings` is the score after this ball. It is read before the first wait, so it can't have moved on.
  async function improve(ball, innings) {
    const before = lastBall?.seq === ball.seq - 1 ? lastBall : null;
    lastBall = ball;
    if (!llm.enabled) return null;
    const kind = kindOfBall(ball);
    if ((book.get(kind)?.length ?? 0) < ENOUGH_LINES) return addToBook(ball, kind);
    return isWatched() ? writeLive(ball, innings, before) : null;
  }

  async function addToBook(ball, kind) {
    const have = book.get(kind) ?? [];
    if (Date.now() - (askedAt.get(kind) ?? 0) < ASK_AGAIN_AFTER_MS || !budget.spend()) return null;
    askedAt.set(kind, Date.now());
    const fresh = (await askForLines(llm, kind, Object.keys(slotsFor(ball)))).filter((line) => !have.includes(line));
    if (!fresh.length) return null;
    book.set(kind, [...have, ...fresh].slice(0, ENOUGH_LINES));
    await Phrases.updateOne({ kind }, { $set: { lines: book.get(kind) } }, { upsert: true });
    return ball.commentary?.source === 'auto' ? pickLine(ball) : null;
  }

  // Big moments may get a live line more often than a quiet single.
  async function writeLive(ball, innings, before) {
    const isBig = ball.wicket || ball.batRuns >= 4;
    if (Date.now() - lastLiveAt < (isBig ? BIG_BALL_GAP_MS : QUIET_BALL_GAP_MS) || !budget.spend()) return null;
    lastLiveAt = Date.now();
    return askForLiveLine(llm, ball, momentOf(ball, innings, before));
  }

  return { comment, improve };
}

const listSlots = (names) => names.map((name) => `{${name}}`).join(' ');

// Asks for lines about one kind of ball and keeps only the ones that pass every check.
export async function askForLines(llm, kind, slotNames) {
  const { lines } = await llm.askJson({
    system: COMMENTARY_PROMPT,
    user: `Delivery: ${kind}\nPlaceholders: ${listSlots(slotNames)}`,
    timeoutMs: 15_000,
    maxTokens: 900,
  });
  return (Array.isArray(lines) ? lines : []).filter((line) => isSafeLine(line, kind, slotNames));
}
