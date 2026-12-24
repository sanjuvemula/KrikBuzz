import { beforeEach, expect, it } from 'vitest';
import { createWatchdog } from '../src/live/watchdog.js';

let time;
let databaseUp;
let match;
let isStuck;
beforeEach(() => {
  time = 1_000_000;
  databaseUp = true;
  match = { lastBallAt: null };
  isStuck = createWatchdog({
    match, limitMs: 60_000, now: () => time, pingDatabase: async () => { if (!databaseUp) throw new Error('down'); },
  });
});

it('is happy while balls keep coming', async () => {
  for (let i = 0; i < 100; i += 1) {
    time += 2500;
    match.lastBallAt = time;
    expect(await isStuck()).toBe(false);
  }
});

it('notices a match that stopped, or never started', async () => {
  time += 60_000;
  expect(await isStuck()).toBe(false);
  time += 1;
  expect(await isStuck()).toBe(true);
  match.lastBallAt = time;
  expect(await isStuck()).toBe(false);
  time += 60_001;
  expect(await isStuck()).toBe(true);
});

it('gives the match a full minute again after the database was down', async () => {
  match.lastBallAt = time;
  databaseUp = false;
  time += 300_000;
  expect(await isStuck()).toBe(false);
  databaseUp = true;
  time += 10_000;
  expect(await isStuck()).toBe(false);
  time += 50_001;
  expect(await isStuck()).toBe(true);
});

it('does not trust an old ball from before a restart', async () => {
  match.lastBallAt = time - 3_600_000;
  expect(await isStuck()).toBe(false);
});
