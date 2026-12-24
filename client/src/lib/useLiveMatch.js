import { useEffect, useState } from 'react';
import { api } from './api.js';
import { loadMatch, saveMatch } from './savedMatch.js';

const LONGEST_WAIT_MS = 8000;
const SILENCE_MS = 12_000; // balls come every 2.5 s, so this much silence means trouble
const SAVE_EVERY_MS = 10_000;
const MOST_MESSAGES = 200;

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

const addMessage = (messages, message) =>
  (messages.some(({ id }) => id === message.id) ? messages : [...messages, message].slice(-MOST_MESSAGES));

const EMPTY = { match: null, balls: [], fans: null, status: 'loading', savedAt: null, chat: null, leaderboard: null, summaries: [] };

// Keeps a live connection to one match.
// status: loading, live, reconnecting, offline (showing a saved score) or failed
export function useLiveMatch(matchId) {
  const [state, setState] = useState(EMPTY);

  useEffect(() => {
    let closed = false;
    let ws = null;
    let lastSeq = null; // the last ball we have; sent to the server when we reconnect
    let failures = 0;
    let retryTimer;
    let silenceTimer;
    let flushTimer;
    let inbox = [];
    let caughtUp = false; // false until the first replay has arrived completely

    const update = (change) => setState((old) => ({ ...old, ...change }));

    // After a reconnect many balls arrive together. Showing them in one go avoids flicker.
    function flush() {
      flushTimer = null;
      const incoming = inbox;
      inbox = [];
      setState((old) => ({ ...old, balls: addBalls(old.savedAt ? [] : old.balls, incoming), savedAt: null }));
    }

    function expectBallSoon() {
      clearTimeout(silenceTimer);
      silenceTimer = setTimeout(() => ws?.close(), SILENCE_MS);
    }

    function retry() {
      if (closed) return;
      failures += 1;
      setState((old) => {
        if (old.savedAt) return old;
        if (old.balls.length) return { ...old, status: 'reconnecting' };
        const saved = loadMatch();
        return saved ? { ...old, ...saved, status: 'offline' } : { ...old, status: 'failed' };
      });
      // Wait longer each time, plus a random bit so all fans don't return at the same instant.
      const wait = Math.min(LONGEST_WAIT_MS, 500 * 2 ** (failures - 1)) * (0.5 + Math.random() / 2);
      clearTimeout(retryTimer);
      retryTimer = setTimeout(connect, wait);
    }

    // Chat and points have no numbering like balls, so after a gap we fetch them again.
    async function loadTheRest() {
      const get = (path) => api(`/matches/${matchId}/${path}`).catch(() => ({}));
      const [{ messages }, { leaderboard }, { summaries }] = await Promise.all([get('chat'), get('leaderboard'), get('summaries')]);
      if (closed) return;
      setState((old) => ({
        ...old,
        chat: messages ?? old.chat ?? [],
        leaderboard: leaderboard ?? old.leaderboard ?? [],
        summaries: summaries ?? old.summaries,
      }));
    }

    const handlers = {
      ball(ball) {
        expectBallSoon();
        if (ball.seq <= lastSeq) return;
        lastSeq = ball.seq;
        inbox.push(ball);
        if (caughtUp) flushTimer ??= setTimeout(flush, 30);
      },
      ready(message) {
        failures = 0;
        if (message.lastSeq < lastSeq) {
          // The server's match started again from zero, so our balls are out of date.
          lastSeq = null;
          update({ balls: [] });
          ws.close();
          return;
        }
        caughtUp = true;
        flush();
        update({ status: 'live' });
        loadTheRest();
      },
      fans: ({ count }) => update({ fans: count }),
      commentary: ({ ballSeq, commentary }) => setState((old) => ({
        ...old, balls: old.balls.map((ball) => (ball.seq === ballSeq ? { ...ball, commentary } : ball)),
      })),
      chat: ({ message }) => setState((old) => ({ ...old, chat: addMessage(old.chat ?? [], message) })),
      leaderboard: ({ leaderboard }) => update({ leaderboard }),
      summary: ({ summary }) => setState((old) => ({ ...old, summaries: [summary, ...old.summaries].slice(0, 4) })),
    };

    async function connect() {
      if (closed) return;
      if (lastSeq === null) {
        try {
          const { match } = await api(`/matches/${matchId}`);
          if (closed) return;
          lastSeq = match.gameStartSeq - 1; // replay the whole current game
          caughtUp = false;
          inbox = [];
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
        handlers[message.type]?.(message);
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

    const saveTimer = setInterval(() => setState((old) => {
      if (old.status === 'live') saveMatch(old.match, old.balls);
      return old;
    }), SAVE_EVERY_MS);

    window.addEventListener('online', reconnectNow);
    connect();
    return () => {
      closed = true;
      window.removeEventListener('online', reconnectNow);
      clearInterval(saveTimer);
      [retryTimer, silenceTimer, flushTimer].forEach(clearTimeout);
      ws?.close();
    };
  }, [matchId]);

  return {
    ...state,
    addMessage: (message) => setState((old) => ({ ...old, chat: addMessage(old.chat ?? [], message) })),
    setLeaderboard: (leaderboard) => setState((old) => ({ ...old, leaderboard })),
  };
}
