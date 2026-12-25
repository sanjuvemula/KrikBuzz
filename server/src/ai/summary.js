import { Ball } from '../models/Ball.js';
import { Summary } from '../models/Summary.js';
import { buildInnings, formatOvers } from '../../../shared/scoring.js';
import { onlyUsesNamesFrom, onlyUsesNumbersFrom } from './checks.js';

const count = (number, word) => `${number} ${word}${number === 1 ? '' : 's'}`;
const bestOf = (list, value) => list.reduce((best, item) => (value(item) > value(best) ? item : best));

// The headline and three highlights, written by code. The AI may only reword them.
export function plainSummary(balls) {
  const innings = buildInnings(balls);
  const { innings: number, result, battingTeam } = balls.at(-1);
  const one = innings[number - 1];
  const own = balls.filter((ball) => ball.innings === number);

  const batter = bestOf(one.batters, (item) => item.runs * 1000 - item.balls);
  const bowler = bestOf(one.bowlers, (item) => item.wickets * 1000 - item.runs);
  const overs = Object.values(Object.groupBy(own, (ball) => ball.over)).map((list) => ({
    over: list[0].over, bowler: list[0].bowler, runs: list.reduce((sum, ball) => sum + ball.batRuns + ball.extraRuns, 0),
  }));
  const bigOver = bestOf(overs, (item) => item.runs);

  return {
    headline: `${battingTeam} finished on ${one.runs}/${one.wickets} in ${formatOvers(one.legalBalls)} overs${result ? `. ${result}` : ''}`,
    highlights: [
      { about: batter.name, text: `${batter.name} top scored with ${batter.runs} off ${count(batter.balls, 'ball')}` },
      { about: bowler.name, text: `${bowler.name} took ${count(bowler.wickets, 'wicket')} for ${count(bowler.runs, 'run')}` },
      { about: bigOver.bowler, text: `Over ${bigOver.over}, bowled by ${bigOver.bowler}, went for ${count(bigOver.runs, 'run')}` },
    ],
  };
}

const SYSTEM = `You reword cricket highlights so they are livelier. You get a headline and 3 highlights.
Keep every name and every number exactly as given, in the sentence it came from. Add no other number, name, record or event.
Each one stays a single sentence of at most 20 words.
Answer with JSON: {"headline": "...", "highlights": ["...", "...", "..."]}`;

export const isGoodRewrite = (text, original, mustMention) =>
  typeof text === 'string' && text.length > 10 && text.length < 200
  && mustMention.every((name) => text.includes(name))
  && onlyUsesNamesFrom(text, original)
  && onlyUsesNumbersFrom(text, original) && onlyUsesNumbersFrom(original, text);

// With useAi false (nobody is watching, or today's budget is used up) our own wording stays.
export async function writeSummary(llm, lastBall, { useAi = llm.enabled } = {}) {
  const { matchId, game, innings, battingTeam } = lastBall;
  const balls = await Ball.find({ matchId, game }).sort({ seq: 1 }).lean();
  const plain = plainSummary(balls);
  const summary = {
    matchId, game, innings, source: 'auto', headline: plain.headline, highlights: plain.highlights.map((item) => item.text),
  };
  if (useAi) {
    try {
      const reply = await llm.askJson({
        system: SYSTEM,
        user: JSON.stringify({ headline: summary.headline, highlights: summary.highlights }),
        timeoutMs: 10_000,
      });
      // Each sentence is checked alone. One that fails keeps our own wording.
      const winner = lastBall.result?.split(' won by')[0];
      const headline = isGoodRewrite(reply.headline, plain.headline, [battingTeam, winner].filter((name) => name && name !== 'Match tied'))
        ? reply.headline : null;
      const highlights = plain.highlights.map(({ about, text }, i) =>
        (isGoodRewrite(reply.highlights?.[i], text, [about]) ? reply.highlights[i] : null));
      if (headline || highlights.some(Boolean)) summary.source = 'ai';
      summary.headline = headline ?? summary.headline;
      summary.highlights = highlights.map((text, i) => text ?? summary.highlights[i]);
    } catch (error) {
      console.warn('Summary without AI:', error.message);
    }
  }
  await Summary.updateOne({ matchId, game, innings }, { $setOnInsert: summary }, { upsert: true });
  return summary;
}
