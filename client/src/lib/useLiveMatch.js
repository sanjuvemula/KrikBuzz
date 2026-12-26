import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { firstScore, saveMatch } from './savedMatch.js';

// Where the WebSocket is. Only a website hosted apart from the server (Vercel) needs to set it.
const SERVER = import.meta.env.VITE_SERVER_URL || window.location.href;
const LONGEST_WAIT_MS = 8000;
const SILENCE_MS = 12_000; // balls come every 2.5 s, so this much silence means trouble
const SAVE_EVERY_MS = 10_000;
const MOST_MESSAGES = 200;
const WORTH_MENTIONING = 3; // missed balls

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

const whatWasMissed = (balls) => ({
  balls: balls.length,
  runs: balls.reduce((sum, ball) => sum + ball.batRuns + ball.extraRuns, 0),
  wickets: balls.filter((ball) => ball.wicket).length,
});

const EMPTY = {
  match: null, balls: [], fans: null, status: 'loading', savedAt: null, missed: null,
  chat: null, leaderboard: null, summaries: [], reactions: null,
  caughtUpTo: null, // balls after this one arrived live
};

// Keeps a live connection to one match.
// status: loading, connecting (a first score is on screen), live, reconnecting, offline or failed
export function useLiveMatch(matchId) {
  const [state, setState] = useState(() => {
    const first = firstScore();
    return first ? { ...EMPTY, ...first, status: 'connecting' } : EMPTY;
  });
  const socket = useRef(null);
  const latest = useRef(state);
  useEffect(() => { latest.current = state; });

  useEffect(() => {
    let closed = false;
    let ws = null;
    let lastSeq = latest.current.balls.at(-1)?.seq ?? null; // sent to the server on every connect
    let failures = 0;
    let retryTimer;
    let silenceTimer;
    let flushTimer;
    let inbox = [];
    let caughtUp = false; // false until everything we missed has arrived
    let hasBeenLive = false;

    const update = (change) => setState((old) => ({ ...old, ...change }));

    // After a reconnect many balls arrive together. Showing them in one go avoids flicker.
    function flush() {
      flushTimer = null;
      const incoming = inbox;
      inbox = [];
      setState((old) => ({ ...old, balls: addBalls(old.balls, incoming), savedAt: null }));
    }

    function expectBallSoon() {
      clearTimeout(silenceTimer);
      silenceTimer = setTimeout(connectionLost, SILENCE_MS);
    }

    // On a dead network the browser can take a minute to say a socket is closed, so we don't wait for it.
    function hangUp() {
      clearTimeout(silenceTimer);
      const old = ws;
      ws = null;
      if (!old) return;
      old.onmessage = null;
      old.onclose = null;
      old.close();
    }

    function connectionLost() {
      hangUp();
      retry();
    }

    function retry() {
      if (closed) return;
      failures += 1;
      setState((old) => {
        if (!old.balls.length) return { ...old, status: 'failed' };
        return { ...old, status: old.savedAt ? 'offline' : 'reconnecting' };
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
          update({ balls: [], savedAt: null, status: 'loading' });
          hangUp();
          connect();
          return;
        }
        if (hasBeenLive && inbox.length >= WORTH_MENTIONING) update({ missed: whatWasMissed(inbox) });
        caughtUp = true;
        hasBeenLive = true;
        flush();
        update({ status: 'live', caughtUpTo: lastSeq });
        loadTheRest();
      },
      fans: ({ count }) => update({ fans: count }),
      commentary: ({ ballSeq, commentary }) => setState((old) => ({
        ...old, balls: old.balls.map((ball) => (ball.seq === ballSeq ? { ...ball, commentary } : ball)),
      })),
      chat: ({ message }) => setState((old) => ({ ...old, chat: addMessage(old.chat ?? [], message) })),
      leaderboard: ({ leaderboard }) => update({ leaderboard }),
      summary: ({ summary }) => setState((old) => ({ ...old, summaries: [summary, ...old.summaries].slice(0, 4) })),
      reactions: ({ counts }) => update({ reactions: counts }),
    };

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
      caughtUp = false;
      const url = new URL(`/ws?matchId=${matchId}&since=${lastSeq}`, SERVER);
      url.protocol = url.protocol.replace('http', 'ws');
      const opened = new WebSocket(url);
      ws = opened;
      socket.current = opened;
      expectBallSoon();
      opened.onmessage = ({ data }) => {
        const message = JSON.parse(data);
        handlers[message.type]?.(message);
      };
      opened.onclose = connectionLost;
    }

    // Don't wait for the timer when the phone says it is back online, or wakes up.
    function reconnectNow() {
      if (ws && ws.readyState <= WebSocket.OPEN) return;
      clearTimeout(retryTimer);
      connect();
    }

    function save() {
      const { status, match, balls } = latest.current;
      if (status === 'live') saveMatch(match, balls);
    }
    const onVisibility = () => (document.hidden ? save() : reconnectNow());

    const saveTimer = setInterval(save, SAVE_EVERY_MS);
    window.addEventListener('online', reconnectNow);
    window.addEventListener('offline', connectionLost);
    document.addEventListener('visibilitychange', onVisibility);
    connect();
    return () => {
      closed = true;
      window.removeEventListener('online', reconnectNow);
      window.removeEventListener('offline', connectionLost);
      document.removeEventListener('visibilitychange', onVisibility);
      clearInterval(saveTimer);
      [retryTimer, flushTimer].forEach(clearTimeout);
      hangUp();
    };
  }, [matchId]);

  const react = useCallback((name) => {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify({ type: 'react', name }));
  }, []);

  return {
    ...state,
    react,
    addMessage: (message) => setState((old) => ({ ...old, chat: addMessage(old.chat ?? [], message) })),
    setLeaderboard: (leaderboard) => setState((old) => ({ ...old, leaderboard })),
    closeMissed: () => setState((old) => ({ ...old, missed: null })),
  };
}
