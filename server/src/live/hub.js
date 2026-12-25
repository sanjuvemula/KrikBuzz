import { WebSocketServer } from 'ws';
import { ballsAfter } from '../models/Ball.js';
import { parseSince } from '../lib/parseSince.js';
import { REACTIONS } from '../../../shared/reactions.js';

const PING_EVERY_MS = 30_000;
const MAX_UNSENT_BYTES = 1_000_000;
const COUNT_EVERY_MS = 1000;
const OTHER_SERVER_GONE_MS = 15_000;
const REACTIONS_EVERY_MS = 500;
const MOST_TAPS = 3; // for one fan in that time

// Keeps a list of connected fans for each match and sends them every ball.
export class Hub {
  constructor(matches, bus) {
    this.matches = matches;
    this.bus = bus;
    this.otherCounts = new Map(); // fans connected to other servers
    this.sentCounts = new Map();
    this.fans = new Map([...matches.keys()].map((id) => [id, new Set()]));
    this.server = new WebSocketServer({ noServer: true, maxPayload: 1024, perMessageDeflate: false });
    this.pingTimer = setInterval(() => this.dropDeadConnections(), PING_EVERY_MS);
    this.countTimer = setInterval(() => this.sendFanCounts(), COUNT_EVERY_MS);
    this.taps = new Map(); // reactions waiting to be sent, for each match
    this.reactionTimer = setInterval(() => this.sendReactions(), REACTIONS_EVERY_MS);
  }

  // Runs before the WebSocket opens, so bad requests get a normal HTTP error.
  handleUpgrade(request, socket, head) {
    socket.on('error', () => socket.destroy());
    let url;
    try {
      url = new URL(request.url, 'http://localhost');
    } catch {
      return refuse(socket, '400 Bad Request');
    }
    if (url.pathname !== '/ws') return refuse(socket, '404 Not Found');
    const match = this.matches.get(url.searchParams.get('matchId'));
    if (!match) return refuse(socket, '404 Not Found');
    const since = parseSince(url.searchParams.get('since'));
    if (since === null) return refuse(socket, '400 Bad Request');
    this.server.handleUpgrade(request, socket, head, (ws) => this.join(ws, match, since));
  }

  async join(ws, match, since) {
    const fan = {
      ws,
      alive: true,
      // A number from the future (say, after the database was reset) would hide every
      // new ball, so it is brought back to the newest real one.
      lastSeq: Math.min(since, match.lastSeq),
      waiting: [], // live balls that arrive while we are still reading old ones
      tapsInARow: 0,
    };
    const room = this.fans.get(match.id);

    ws.on('pong', () => { fan.alive = true; });
    ws.on('message', (data) => this.hear(fan, match.id, data));
    ws.on('error', () => ws.terminate());
    ws.on('close', () => room.delete(fan));

    // 1. Join first, so a ball bowled during the next step lands in `waiting`.
    room.add(fan);
    try {
      // 2. Send every ball the fan missed, oldest first.
      const missed = await ballsAfter(match.id, fan.lastSeq);
      missed.forEach((ball) => sendBall(fan, ball.seq, encodeBall(ball)));
      // 3. Then the ones that arrived meanwhile. sendBall skips any already sent.
      fan.waiting.forEach(({ seq, text }) => sendBall(fan, seq, text));
      fan.waiting = null; // 4. From here on, live.
      sendText(fan, JSON.stringify({ type: 'ready', lastSeq: fan.lastSeq }));
      sendText(fan, JSON.stringify({ type: 'fans', count: this.fanCount(match.id) }));
    } catch (error) {
      console.error('Replay failed:', error.message);
      ws.close(1011, 'Could not load missed balls'); // the browser will try again
    }
  }

  broadcastBall(ball) {
    const text = encodeBall(ball); // written once, however many fans there are
    for (const fan of this.fans.get(ball.matchId)) {
      if (fan.waiting) fan.waiting.push({ seq: ball.seq, text });
      else sendBall(fan, ball.seq, text);
    }
  }

  // For messages that are not balls. They never carry a "seq".
  broadcast(matchId, message) {
    const text = JSON.stringify(message);
    for (const fan of this.fans.get(matchId)) sendText(fan, text);
  }

  // The same, but also for fans connected to other servers.
  tellEveryone(matchId, message) {
    this.broadcast(matchId, message);
    this.bus.send('message', { matchId, message });
  }

  fanCount(matchId) {
    let count = this.fans.get(matchId).size;
    for (const other of this.otherCounts.values()) {
      if (Date.now() - other.at < OTHER_SERVER_GONE_MS) count += other.counts[matchId] ?? 0;
    }
    return count;
  }

  rememberOtherCount(serverId, counts) {
    this.otherCounts.set(serverId, { counts, at: Date.now() });
  }

  // Many fans can join together, so the count goes out once a second, and only if it changed.
  sendFanCounts() {
    this.bus.send('fans', Object.fromEntries([...this.fans].map(([id, room]) => [id, room.size])));
    for (const matchId of this.fans.keys()) {
      const count = this.fanCount(matchId);
      if (this.sentCounts.get(matchId) === count) continue;
      this.sentCounts.set(matchId, count);
      this.broadcast(matchId, { type: 'fans', count });
    }
  }

  // The only thing a fan can say here is a reaction. Anything else is ignored.
  hear(fan, matchId, data) {
    let message;
    try {
      message = JSON.parse(data);
    } catch {
      return;
    }
    if (message?.type !== 'react' || !Object.hasOwn(REACTIONS, message.name)) return;
    if (fan.tapsInARow >= MOST_TAPS) return;
    fan.tapsInARow += 1;
    const counts = this.taps.get(matchId) ?? {};
    counts[message.name] = (counts[message.name] ?? 0) + 1;
    this.taps.set(matchId, counts);
  }

  // Taps are added up and sent together. 1000 fans tapping at once is still one message.
  sendReactions() {
    if (!this.taps.size) return;
    for (const [matchId, counts] of this.taps) {
      this.tellEveryone(matchId, { type: 'reactions', counts });
      for (const fan of this.fans.get(matchId)) fan.tapsInARow = 0;
    }
    this.taps.clear();
  }

  // A phone that loses network never says goodbye. No answer to a ping means it is gone.
  dropDeadConnections() {
    for (const room of this.fans.values()) {
      for (const fan of room) {
        if (!fan.alive) {
          fan.ws.terminate();
          continue;
        }
        fan.alive = false;
        fan.ws.ping();
      }
    }
  }

  close() {
    clearInterval(this.pingTimer);
    clearInterval(this.countTimer);
    clearInterval(this.reactionTimer);
    for (const room of this.fans.values()) for (const fan of room) fan.ws.close(1001, 'Server restarting');
    this.server.close();
  }
}

const encodeBall = (ball) => JSON.stringify({ type: 'ball', ...ball });

function sendBall(fan, seq, text) {
  if (seq <= fan.lastSeq) return;
  fan.lastSeq = seq;
  sendText(fan, text);
}

function sendText({ ws }, text) {
  if (ws.readyState !== ws.OPEN) return;
  // A very slow phone would fill our memory. Cut it off: it reconnects and catches up.
  if (ws.bufferedAmount > MAX_UNSENT_BYTES) ws.terminate();
  else ws.send(text);
}

function refuse(socket, status) {
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}
