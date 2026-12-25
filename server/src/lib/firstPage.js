import { ballsAfter } from '../models/Ball.js';

// Puts the current score inside the page itself, so a fan sees it at once instead of
// waiting for the script, then a request, then the WebSocket.
export function createFirstPage(html, match) {
  let readyFor = null;
  let page = null;

  // Made once for each ball, however many fans open the page during that ball.
  return function firstPage() {
    if (readyFor !== match.lastSeq) {
      readyFor = match.lastSeq;
      page = build(html, match).catch((error) => {
        console.error('Page without a score:', error.message);
        readyFor = null;
        return html; // the browser then asks for the score itself
      });
    }
    return page;
  };
}

async function build(html, match) {
  const summary = match.summary();
  const balls = await ballsAfter(match.id, summary.gameStartSeq - 1);
  // "<" is escaped so that nothing in the data can end the script tag early.
  const data = JSON.stringify({ match: summary, balls, savedAt: Date.now() }).replaceAll('<', '\\u003c');
  return html.replace('</head>', () => `<script type="application/json" id="first-score">${data}</script></head>`);
}
