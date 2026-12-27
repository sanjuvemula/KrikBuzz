import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyBall, buildInnings, createInnings, isInningsOver, scoreLine } from '../../shared/scoring.js';
import { REFUSAL, TOO_HARD, writeAnswer } from '../src/ai/ask.js';
import { createBudget } from '../src/ai/budget.js';
import { ENOUGH_LINES, isSafeLine, kindOfBall, slotsFor } from '../src/ai/commentary.js';
import { FACTS } from '../src/ai/facts.js';
import { momentOf } from '../src/ai/moment.js';
import { numbersIn, onlyUsesNumbersFrom } from '../src/ai/checks.js';
import { isGoodRewrite, plainSummary } from '../src/ai/summary.js';
import { nextDelivery } from '../src/cricket/delivery.js';
import { TEAMS } from '../src/cricket/teams.js';
import { Ball } from '../src/models/Ball.js';
import { connectFan, startFakeAi, startTestServer, waitFor } from './helpers.js';

let server;
let ai;
const NOTHING = () => ({});
beforeEach(async () => {
  ai = await startFakeAi(NOTHING);
  server = await startTestServer({ ai: ai.settings });
});
afterEach(async () => {
  await server?.stop();
  ai.stop();
});

const LINES = JSON.parse(readFileSync(new URL('../src/ai/lines.json', import.meta.url), 'utf8'));
const ask = async (question) => (await server.api.post('/api/matches/demo/ask').send({ question }).expect(200)).body;
const allBalls = () => Ball.find({ matchId: 'demo' }).sort({ seq: 1 }).lean();

describe('numbers', () => {
  it('finds digits and number words', () => {
    expect(numbersIn('45 off 20, a fifty with two sixes and a hat-trick')).toEqual(['45', '20', '50', '2', '6', '3']);
    expect(onlyUsesNumbersFrom('He made 45', 'Satam 45 off 20')).toBe(true);
    expect(onlyUsesNumbersFrom('He made 46', 'Satam 45 off 20')).toBe(false);
  });
});

describe('commentary', () => {
  it('sends every ball with a line at once, even while the AI is stuck', async () => {
    ai.reply = () => new Promise(() => {});
    const started = Date.now();
    await server.bowl(20);
    expect(Date.now() - started).toBeLessThan(2000);
    const balls = await allBalls();
    expect(balls.every((ball) => ball.commentary.source === 'auto' && ball.commentary.text.length >= 'Bye'.length)).toBe(true);
  });

  it('puts real names into AI lines, reuses them, and sends the better line later', async () => {
    ai.reply = ({ user }) => (user.startsWith('Delivery') ? { lines: ['{bowler} runs in hard and {batter} is ready for it.'] } : {});
    const fan = await connectFan(`${server.wsUrl}?matchId=demo`);
    await server.bowl(1);
    await waitFor(() => fan.messages.some((message) => message.type === 'commentary'));
    const [ball] = await allBalls();
    const expected = { text: `${ball.bowler} runs in hard and ${ball.striker} is ready for it.`, source: 'ai' };
    expect(fan.messages.find((message) => message.type === 'commentary')).toEqual({ type: 'commentary', ballSeq: 1, commentary: expected });
    expect(ball.commentary).toEqual(expected);

    await server.bowl(200);
    const balls = await allBalls();
    const kinds = new Set(balls.map(kindOfBall));
    expect(ai.requests.filter(({ user }) => user.startsWith('Delivery')).length).toBeLessThanOrEqual(kinds.size);
    expect(balls.slice(-50).filter((one) => one.commentary.source === 'ai').length).toBeGreaterThan(30);
    expect(balls.every((one) => !one.commentary.text.includes('{'))).toBe(true);
    fan.ws.close();
  });

  it('throws away lines that say something the ball does not prove', () => {
    const slots = ['batter', 'bowler', 'zone'];
    const ok = (line, kind = 'four, full') => isSafeLine(line, kind, slots);
    expect(ok('{batter} drives {bowler} through {zone} for four.')).toBe(true);
    expect(ok('{batter} finds the rope, too good for {bowler}.')).toBe(true);
    const bad = [
      '{batter} brings up his fifty with a lovely four.', '{batter} moves to 45 with that four.', 'Kohli would love that one, {batter}.',
      'That is just like Kohli from {batter}.', '{batter} is caught in the deep off {bowler}.', '{captain} claps for {batter} out there.',
      'What a glorious shot that was, simply superb.', '{batter} hits a six over {zone}!', '{batter}', '<b>{batter}</b> hits it hard and far.', 42, null,
    ];
    for (const line of bad) expect(ok(line), String(line)).toBe(false);
    expect(ok('{batter} clears the rope off {bowler}.', 'single, full')).toBe(false);
    expect(isSafeLine('{fielder} takes it cleanly, {batter} is gone.', 'caught, short', ['batter', 'bowler', 'fielder'])).toBe(true);
  });
});

describe('commentary with the book that ships with the code', () => {
  const restart = async (settings) => {
    await server.stop();
    server = await startTestServer({ ai: { ...ai.settings, ...settings }, starterLines: LINES });
  };
  const liveRequests = () => ai.requests.filter(({ system }) => system.includes('watching right now'));

  it('has enough safe lines for every kind of ball the match can bowl', () => {
    const teams = TEAMS.slice(0, 2);
    let innings = createInnings({ number: 1, battingTeam: teams[0].name, bowlingTeam: teams[1].name });
    for (let i = 0; i < 20_000; i += 1) {
      const ball = nextDelivery(innings, ...teams);
      const kind = kindOfBall(ball);
      expect(LINES[kind]?.length, kind).toBe(ENOUGH_LINES);
      for (const line of LINES[kind]) expect(isSafeLine(line, kind, Object.keys(slotsFor(ball))), line).toBe(true);
      applyBall(innings, ball);
      if (isInningsOver(innings)) innings = createInnings({ number: 1, battingTeam: teams[0].name, bowlingTeam: teams[1].name });
      if (i > 300) i += 40; // checking the lines is slow, bowling is not
    }
  });

  it('gives every ball AI commentary with no AI at all', async () => {
    await restart({ apiKey: '' });
    await server.bowl(120);
    const balls = await allBalls();
    expect(balls.every((ball) => ball.commentary.source === 'ai')).toBe(true);
    const wrong = /\bthe (cover|point|third man|fine leg|square leg|midwicket|long on|long off)\b(?! (boundary|fence|rope|fielder))/i;
    expect(balls.map((ball) => ball.commentary.text).filter((text) => wrong.test(text))).toEqual([]);
    expect(ai.requests).toHaveLength(0);
  });

  it('spends nothing while nobody is watching', async () => {
    await restart();
    await server.bowl(130);
    await new Promise((resolve) => { setTimeout(resolve, 100); });
    expect(ai.requests).toHaveLength(0);
  });

  it('writes about the exact ball while a fan is watching, and code fills in the score', async () => {
    await restart();
    ai.reply = ({ user }) => ({ line: `{bowler} to {batter}. ${user.match(/Fact: (.*)/)[1]}` });
    const fan = await connectFan(`${server.wsUrl}?matchId=demo`);
    await server.bowl(1);
    await waitFor(() => fan.messages.some((message) => message.type === 'commentary'));
    const [ball] = await allBalls();
    const { ballSeq, commentary } = fan.messages.find((message) => message.type === 'commentary');
    expect(ballSeq).toBe(1);
    expect(commentary).toEqual({ text: expect.stringContaining(`${ball.bowler} to ${ball.striker}. `), source: 'live' });
    expect(commentary.text).not.toMatch(/[{}]/);
    expect(commentary.text).toMatch(/\d/);
    expect(ball.commentary).toEqual(commentary); // fans who open the page later see it too
    await server.bowl(20); // all within a second, so no more live lines yet
    expect(liveRequests()).toHaveLength(1);
    fan.ws.close();
  });

  it('keeps the first line when the live one has a number of its own', async () => {
    await restart();
    ai.reply = () => ({ line: '{batter} moves to 57 off {bowler}, what a player.' });
    const fan = await connectFan(`${server.wsUrl}?matchId=demo`);
    await server.bowl(1);
    await waitFor(() => liveRequests().length === 1);
    await new Promise((resolve) => { setTimeout(resolve, 100); });
    expect(fan.messages.some((message) => message.type === 'commentary')).toBe(false);
    fan.ws.close();
  });

  it('stops at the daily budget and never borrows the model that fans use', async () => {
    await restart({ dailyBudget: 0 });
    const fan = await connectFan(`${server.wsUrl}?matchId=demo`);
    await server.bowl(130);
    expect(ai.requests).toHaveLength(0);
    fan.ws.close();
    await restart();
    ai.reply = () => ({ status: 503 });
    const second = await connectFan(`${server.wsUrl}?matchId=demo`);
    await server.bowl(1);
    await waitFor(() => ai.requests.length === 1);
    await new Promise((resolve) => { setTimeout(resolve, 100); });
    expect(ai.requests.map(({ model }) => model)).toEqual(['small']);
    second.ws.close();
  });
});

describe('the fact given to the AI for a live line', () => {
  const fill = ({ fact, slots }, ball) => fact.replace(/\{(\w+)\}/g, (_, name) => ({ batter: ball.striker, bowler: ball.bowler, ...slots })[name]);

  it('is true for every ball of ten matches', () => {
    const seen = new Set();
    for (let game = 0; game < 10; game += 1) {
      const [first, second] = TEAMS;
      const bowled = [];
      for (const [number, batting, bowling] of [[1, first, second], [2, second, first]]) {
        const target = number === 2 ? bowled.reduce((sum, ball) => sum + ball.batRuns + ball.extraRuns, 1) : null;
        const innings = createInnings({ number, battingTeam: batting.name, bowlingTeam: bowling.name, target });
        while (!isInningsOver(innings)) {
          const ball = { innings: number, battingTeam: batting.name, bowlingTeam: bowling.name, ...nextDelivery(innings, batting, bowling) };
          applyBall(innings, ball);
          Object.assign(ball, { score: scoreLine(innings), inningsEnd: isInningsOver(innings) });
          ball.result = number === 2 && ball.inningsEnd ? 'Someone won by 3 runs' : null;
          const before = bowled.at(-1);
          bowled.push(ball);
          const soFar = bowled.filter((other) => other.innings === number);
          const mine = soFar.filter((other) => other.striker === ball.striker);
          const runs = soFar.reduce((sum, other) => sum + other.batRuns + other.extraRuns, 0);
          const wickets = soFar.filter((other) => other.wicket);
          const legal = soFar.filter((other) => !['wide', 'noball'].includes(other.extraType)).length;
          const truths = {
            'This ball ends the match. {result}.': () => ball.result,
            'This ball ends the innings. {team} finish on {score}.': () => ball.inningsEnd && `${runs}/${wickets.length}`,
            '{batter} hit the ball before this one to the boundary too.': () => before.batRuns >= 4 && ball.batRuns >= 4 && before.striker,
            'The over ends with {team} on {score}.': () => legal % 6 === 0 && `${runs}/${wickets.length}`,
            '{team} are {score} after {overs} overs.': () => `${runs}/${wickets.length} after ${Math.floor(legal / 6)}.${legal % 6}`,
            '{team} now need {needed} to win.': () => `${target - runs} run${target - runs === 1 ? '' : 's'} from ${60 - legal} ball${legal === 59 ? '' : 's'}`,
            '{batter} now has {innings}.': () => !ball.wicket && `${mine.reduce((sum, other) => sum + other.batRuns, 0)} off ${mine.filter((other) => other.extraType !== 'wide').length}`,
            '{batter} is out for {innings}.': () => ball.wicket && `${mine.reduce((sum, other) => sum + other.batRuns, 0)} off ${mine.filter((other) => other.extraType !== 'wide').length}`,
            '{bowler} now has {wickets} in this innings.': () => {
              const taken = wickets.filter((other) => other.bowler === ball.bowler && other.wicket.kind !== 'run out').length;
              return ball.wicket && `${taken} wicket${taken === 1 ? '' : 's'} in`;
            },
          };
          for (const random of [0, 0.3, 0.6, 0.99]) {
            const moment = momentOf(ball, innings, before, () => random);
            seen.add(moment.fact);
            const truth = truths[moment.fact]();
            expect(truth, moment.fact).toBeTruthy();
            expect(fill(moment, ball)).toContain(truth);
            expect(numbersIn(moment.fact)).toEqual([]); // the AI is never shown a number
          }
        }
      }
    }
    expect(seen.size).toBe(9); // every fact came up
  });
});

it('starts a new budget every day', () => {
  let now = new Date('2026-12-26T10:00:00Z');
  const budget = createBudget(2, () => now);
  expect([budget.spend(), budget.spend(), budget.spend()]).toEqual([true, true, false]);
  now = new Date('2026-12-27T00:00:01Z');
  expect(budget.spend()).toBe(true);
});

describe('ask the match', () => {
  it('answers plain questions from stored balls without the AI', async () => {
    await server.bowl(50);
    const askedAi = () => ai.requests.filter(({ system }) => system.startsWith('You sort questions')).length;
    const balls = (await allBalls()).filter((ball) => ball.game === server.match.game);
    const batters = buildInnings(balls).flatMap((innings) => innings.batters);
    const most = Math.max(...batters.map((batter) => batter.runs));
    const { answer, answered } = await ask('Who is the top scorer?');
    expect(answered).toBe(true);
    const leaders = batters.filter((batter) => batter.runs === most);
    for (const { name, runs, balls: faced } of leaders) {
      expect(answer).toContain(name);
      expect(answer).toContain(String(runs));
      expect(answer).toContain(String(faced));
    }
    for (const question of ['What is the score?', 'who has the most wickets', "What's the run rate right now?", 'last wicket?', 'how many sixes',
      'Who is batting?', 'who won', `How many runs has ${balls[0].striker} scored?`, `${balls[0].striker.split(' ')[1]} score`, 'runs in over 1', 'target?']) {
      expect((await ask(question)).answered, question).toBe(true);
    }
    expect(askedAi()).toBe(0);
  });

  it('lets the AI choose the facts, but never the words or numbers', async () => {
    await server.bowl(20);
    ai.reply = () => ({ facts: [{ fact: 'top_scorer', team: null }], answer: 'Kohli scored 999' });
    const { answer } = await ask('sabse zyada run kisne banaye?');
    expect(answer).toMatch(/top scorer/);
    expect(answer).not.toMatch(/999|Kohli/);
    expect(answer).toBe((await ask('top scorer')).answer);
    expect(ai.requests.at(-1)).toMatchObject({ model: 'big' });
  });

  it('refuses what the data cannot answer', async () => {
    await server.bowl(20);
    const refused = { answer: REFUSAL, answered: false };
    ai.reply = () => ({ facts: [] });
    for (const question of ['What is the weather?', 'Who will win the World Cup?', 'top scorer in the 2011 world cup']) {
      expect(await ask(question)).toEqual(refused);
    }
    for (const reply of [{ facts: [{ fact: 'player', player: 'Virat Kohli' }] }, { facts: [{ fact: 'weather' }] }, { facts: [{ fact: 'constructor' }] },
      { facts: [{ fact: 'player' }] }, { facts: 'top_scorer' }, { facts: [{ fact: 'top_scorer', team: 'India' }] },
      { facts: [{ fact: 'top_scorer', player: 'Virat Kohli' }] }, { facts: [{ fact: 'score' }, { fact: 'weather' }] }]) {
      ai.reply = () => reply;
      expect(await ask('How many runs did Kohli make?'), JSON.stringify(reply)).toEqual(refused);
    }
  });

  it('says it only knows simple questions when the AI is broken, instead of blaming the data', async () => {
    await server.bowl(20);
    for (const reply of ['nonsense', { status: 500 }, { status: 401 }]) {
      ai.reply = () => reply;
      expect(await ask('sabse zyada run kisne banaye?'), JSON.stringify(reply)).toEqual({ answer: TOO_HARD, answered: false });
      expect((await ask('top scorer')).answered).toBe(true);
    }
  });

  it('checks the question', async () => {
    await server.api.post('/api/matches/demo/ask').send({}).expect(400);
    await server.api.post('/api/matches/demo/ask').send({ question: 'x'.repeat(201) }).expect(400);
  });

  it('takes the last over to be the last finished one, even after a wide starts the next', () => {
    const ball = (over, batRuns, extraType = null) => ({ innings: 1, over, bowler: `Bowler ${over}`, batRuns, extraType, extraRuns: extraType ? 1 : 0, wicket: null, inningsEnd: false });
    const answer = (balls, fact) => writeAnswer([{ fact }], { balls, teams: TEAMS.slice(0, 2), innings: [{ number: 1 }] });
    const first = Array.from({ length: 6 }, () => ball(1, 1));
    expect(answer(first.slice(0, 5), 'last_over')).toBe('No over has finished yet.');
    const balls = [...first, { ...ball(2, 0, 'wide'), score: { overs: '1.0' } }];
    expect(answer(balls, 'last_over')).toBe('Over 1 of innings 1, bowled by Bowler 1, had 6 runs and 0 wickets.');
    expect(answer(balls, 'over')).toBe('Over 2 of innings 1, bowled by Bowler 2, has 1 run and 0 wickets so far.');
  });

  it('has an answer for every fact at every moment of a match', async () => {
    const teams = TEAMS.slice(0, 2);
    const player = teams[0].players[0];
    for (let run = 0; run < 5; run += 1) {
      const balls = [];
      const innings = createInnings({ number: 1, battingTeam: teams[0].name, bowlingTeam: teams[1].name });
      while (!isInningsOver(innings)) {
        const ball = { innings: 1, battingTeam: teams[0].name, bowlingTeam: teams[1].name, ...nextDelivery(innings, ...teams) };
        applyBall(innings, ball);
        balls.push({ ...ball, score: scoreLine(innings), inningsEnd: isInningsOver(innings) });
        const game = { balls, teams, innings: buildInnings(balls), previousResult: null };
        for (const fact of Object.keys(FACTS)) {
          const answer = writeAnswer([{ fact, player }], game);
          expect(answer, fact).toBeTruthy();
          expect(answer, fact).not.toMatch(/undefined|null|NaN|Infinity/);
        }
      }
    }
  });
});

describe('innings summary', () => {
  const finishInnings = async () => { do await server.match.bowl(); while (!server.match.lastBall.inningsEnd); };
  const summaries = async () => (await server.api.get('/api/matches/demo/summaries').expect(200)).body.summaries;

  it('writes 3 highlights from the data when an innings ends', async () => {
    const fan = await connectFan(`${server.wsUrl}?matchId=demo`);
    await finishInnings();
    await waitFor(() => fan.messages.some((message) => message.type === 'summary'));
    const [summary] = await summaries();
    const plain = plainSummary(await allBalls());
    expect(summary).toMatchObject({ game: 1, innings: 1, source: 'auto', headline: plain.headline });
    expect(summary.highlights).toEqual(plain.highlights.map((item) => item.text));
    expect(summary.highlights).toHaveLength(3);
    fan.ws.close();
  });

  it('checks every number and name in a rewrite, in both directions', () => {
    const fact = 'Dhruv Satam top scored with 40 off 23 balls';
    const good = (text) => isGoodRewrite(text, fact, ['Dhruv Satam']);
    expect(good('A classy 40 off 23 balls from Dhruv Satam lit up the innings')).toBe(true);
    expect(good('Dhruv Satam smashed 40 off 23 balls with 5 sixes')).toBe(false); // added
    expect(good('Dhruv Satam made a brilliant 40')).toBe(false); // left out
    expect(good('Dhruv Satam made 40 off 23 balls, his third fifty')).toBe(false); // in words
    expect(good('Dhruv Satam outshone Vikram Rao with 40 off 23 balls')).toBe(false); // new name
    expect(good('Kohli would clap for Dhruv Satam and his 40 off 23 balls')).toBe(false);
  });

  it('keeps honest rewrites and drops the ones that change a number or a name', async () => {
    ai.reply = ({ system, user }) => {
      if (!system.includes('reword')) return {};
      const { headline, highlights } = JSON.parse(user);
      return {
        headline: `What an innings! ${headline}`,
        highlights: [`${highlights[0]}, a joy to watch`, highlights[1].replace(/\d+/, '99'), highlights[2].replace(/bowled by .*?,/, 'bowled by Bumrah,')],
      };
    };
    const fan = await connectFan(`${server.wsUrl}?matchId=demo`);
    await finishInnings();
    await vi.waitFor(async () => expect(await summaries()).toHaveLength(1));
    const [summary] = await summaries();
    fan.ws.close();
    const plain = plainSummary(await allBalls()).highlights.map((item) => item.text);
    expect(summary.source).toBe('ai');
    expect(summary.headline).toMatch(/^What an innings!/);
    expect(summary.highlights).toEqual([`${plain[0]}, a joy to watch`, plain[1], plain[2]]);
  });
});
