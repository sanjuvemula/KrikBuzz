// Fills server/src/ai/lines.json: AI commentary for every kind of ball, written ahead of time.
// Only kinds with too few lines are asked for, so it is safe to run again.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { askForLines, ENOUGH_LINES, isSafeLine, kindOfBall, slotsFor } from '../src/ai/commentary.js';
import { createLlm } from '../src/ai/llm.js';
import { LENGTHS, WICKET_KINDS } from '../src/cricket/delivery.js';

const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const { AI_BASE_URL: baseUrl, AI_API_KEY: apiKey, AI_MODEL: model, AI_SMART_MODEL: smartModel } = process.env;
const llm = createLlm({ baseUrl, apiKey, model, smartModel });

// One example ball for every kind the simulator can bowl.
const plain = { striker: 'x', bowler: 'x', batRuns: 0, extraRuns: 0, extraType: null, wicket: null, zone: null, length: null };
const examples = [
  ...LENGTHS.flatMap(([, length]) => [
    ...[0, 1, 2, 3, 4, 6].map((batRuns) => ({ ...plain, length, batRuns, zone: batRuns ? 'x' : null })),
    ...WICKET_KINDS.map(([, kind]) => ({
      ...plain, length, wicket: { kind, fielder: ['caught', 'run out', 'stumped'].includes(kind) ? 'x' : null },
    })),
  ]),
  { ...plain, extraType: 'wide', extraRuns: 1 }, { ...plain, extraType: 'wide', extraRuns: 5 },
  { ...plain, extraType: 'noball', extraRuns: 1 }, { ...plain, extraType: 'noball', extraRuns: 1, batRuns: 4, zone: 'x' },
  { ...plain, extraType: 'bye', extraRuns: 1 }, { ...plain, extraType: 'legbye', extraRuns: 1 },
];

const file = new URL('../src/ai/lines.json', import.meta.url);
const old = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
const kinds = examples.map((ball) => {
  const kind = kindOfBall(ball);
  const slots = Object.keys(slotsFor(ball));
  return { kind, slots, lines: new Set((old[kind] ?? []).filter((line) => isSafeLine(line, kind, slots))) };
});

// Four at a time and three tries each, which stays inside the free limits.
const todo = [1, 2, 3].flatMap(() => kinds);
async function worker() {
  for (let next = todo.shift(); next; next = todo.shift()) {
    const { kind, slots, lines } = next;
    if (lines.size >= ENOUGH_LINES) continue;
    try {
      for (const line of await askForLines(llm, kind, slots)) lines.add(line);
    } catch (error) {
      console.warn(`${kind}: ${error.message.slice(0, 90)}`);
    }
  }
}
await Promise.all([1, 2, 3, 4].map(worker));

kinds.sort((a, b) => a.kind.localeCompare(b.kind));
const book = Object.fromEntries(kinds.map(({ kind, lines }) => [kind, [...lines].slice(0, ENOUGH_LINES)]));
writeFileSync(file, `${JSON.stringify(book, null, 2)}\n`);
const short = Object.entries(book).filter(([, lines]) => lines.length < ENOUGH_LINES).map(([kind, lines]) => `${kind} (${lines.length})`);
console.log(`${kinds.length} kinds, ${Object.values(book).flat().length} lines. Short: ${short.join(', ') || 'none'}`);
