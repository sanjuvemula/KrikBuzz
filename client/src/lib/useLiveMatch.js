import { useEffect, useState } from 'react';
import { api } from './api.js';

const LONGEST_WAIT_MS = 8000;
const SILENCE_MS = 12_000; // balls come every 2.5 s, so this much silence means trouble

// Adds new balls, ignores repeats, and keeps only this game and the one before it.
export function addBalls(current, incoming) {
  let lastSeq = current.at(-1)?.seq ?? 0;
  const fresh = incoming.filter((ball) => {
    if (ball.seq <= lastSeq) return false;
    lastSeq = ball.seq;
    return true;
  });
  if (!fresh.length) return current;
  const all = [...current, ...fresh];
  const oldestGame = all.at(-1).game - 1;
  return all[0].game < oldestGame ? all.filter((ball) => ball.game >= oldestGame) : all;
}

// Keeps a live connection to one match.
// status: loading, live, reconnecting or failed
export function useLiveMatch(matchId) {
  const [state, setState] = useState({ match: null, balls: [], fans: null, status: 'loading' });

  useEffect(() => {
    let closed = false;
    let ws = null;
    let lastSeq = null; // the last ball we have; sent to the server when we reconnect
    let failures = 0;
    let retryTimer;
    let silenceTimer;
    let flushTimer;
    let inbox = [];

    const update = (change) => setState((old) => ({ ...old, ...change }));

    // After a reconnect many balls arrive together. Showing them in one go avoids flicker.
    function flush() {
      flushTimer = null;
      const incoming = inbox;
      inbox = [];
      setState((old) => ({ ...old, balls: addBalls(old.balls, incoming) }));
    }

    function expectBallSoon() {
      clearTimeout(silenceTimer);
      silenceTimer = setTimeout(() => ws?.close(), SILENCE_MS);
    }

    function retry() {
      if (closed) return;
      failures += 1;
      setState((old) => ({ ...old, status: old.match ? 'reconnecting' : 'failed' }));
      // Wait longer each time, plus a random bit so all fans don't return at the same instant.
      const wait = Math.min(LONGEST_WAIT_MS, 500 * 2 ** (failures - 1)) * (0.5 + Math.random() / 2);
      clearTimeout(retryTimer);
      retryTimer = setTimeout(connect, wait);
    }

    async function connect() {
      if (closed) return;
      if (lastSeq === null) {
        try {
          const { match } = await api(`/matches/${matchId}`);
          if (closed) return;
          lastSeq = match.gameStartSeq - 1; // replay the whole current game
          update({ match });
        } catch {
          retry();
          return;
        }
      }
      const url = new URL(`/ws?matchId=${matchId}&since=${lastSeq}`, window.location.href);
      url.protocol = url.protocol.replace('http', 'ws');
      const socket = new WebSocket(url);
      ws = socket;
      expectBallSoon();

      socket.onmessage = ({ data }) => {
        const message = JSON.parse(data);
        if (message.type === 'ball') {
          expectBallSoon();
          if (message.seq <= lastSeq) return;
          lastSeq = message.seq;
          inbox.push(message);
          flushTimer ??= setTimeout(flush, 30);
        } else if (message.type === 'ready') {
          failures = 0;
          if (message.lastSeq < lastSeq) {
            // The server's match started again from zero, so our balls are out of date.
            lastSeq = null;
            update({ balls: [] });
            socket.close();
          } else {
            update({ status: 'live' });
          }
        } else if (message.type === 'fans') {
          update({ fans: message.count });
        }
      };
      socket.onclose = () => {
        clearTimeout(silenceTimer);
        if (ws === socket) retry();
      };
    }

    // Don't wait for the timer when the phone says it is back online.
    function reconnectNow() {
      if (ws && ws.readyState <= WebSocket.OPEN) return;
      clearTimeout(retryTimer);
      connect();
    }

    window.addEventListener('online', reconnectNow);
    connect();
    return () => {
      closed = true;
      window.removeEventListener('online', reconnectNow);
      [retryTimer, silenceTimer, flushTimer].forEach(clearTimeout);
      ws?.close();
    };
  }, [matchId]);

  return state;
}
