import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { createFirstPage } from '../src/lib/firstPage.js';
import { Ball } from '../src/models/Ball.js';
import { startTestServer } from './helpers.js';

let server;
beforeAll(async () => { server = await startTestServer(); });
afterAll(() => server?.stop());

const HTML = '<html><head><title>x</title></head><body></body></html>';
const scoreIn = (page) => JSON.parse(page.match(/id="first-score">(.*?)<\/script>/)[1]);

it('carries every ball of the current game, once per ball', async () => {
  await server.bowl(30);
  const firstPage = createFirstPage(HTML, server.match);
  const reads = vi.spyOn(Ball, 'find');
  const pages = await Promise.all(Array.from({ length: 50 }, firstPage));
  expect(new Set(pages).size).toBe(1);
  expect(reads).toHaveBeenCalledTimes(1);
  reads.mockRestore();
  const { match, balls } = scoreIn(pages[0]);
  expect(match.lastSeq).toBe(30);
  expect(balls.map((ball) => ball.seq)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));

  await server.bowl(1);
  expect(scoreIn(await firstPage()).balls).toHaveLength(31);
});

it('cannot be broken by text inside the data', async () => {
  const match = { id: 'demo', lastSeq: 1, summary: () => ({ title: '</script><script>alert(1)</script>', gameStartSeq: 1 }) };
  const page = await createFirstPage(HTML, match)();
  expect(page.match(/<script/g)).toHaveLength(1);
  expect(scoreIn(page).match.title).toBe('</script><script>alert(1)</script>');
});

it('still sends the page when the database fails, and tries again next time', async () => {
  const firstPage = createFirstPage(HTML, server.match);
  const find = vi.spyOn(Ball, 'find').mockImplementationOnce(() => { throw new Error('database down'); });
  expect(await firstPage()).toBe(HTML);
  find.mockRestore();
  expect(await firstPage()).toContain('first-score');
});
