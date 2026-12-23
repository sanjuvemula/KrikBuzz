import { randomUUID } from 'node:crypto';
import { createClient } from 'redis';

const CHANNEL = 'krikbuzz';

// Lets several servers talk to each other. With one server there is nobody to talk to.
export class LocalBus {
  constructor() {
    this.id = randomUUID();
    this.taken = new Map();
  }

  onMessage() {}

  send() {}

  // Allows `limit` uses of `key` in any `windowMs`. Returns 0 if this one is allowed,
  // or how many milliseconds to wait. Refused tries do not count.
  async takeSlot(key, limit, windowMs) {
    const now = Date.now();
    const recent = (this.taken.get(key) ?? []).filter((time) => time > now - windowMs);
    if (recent.length >= limit) return recent[0] + windowMs - now;
    recent.push(now);
    this.taken.set(key, recent);
    if (this.taken.size > 10_000) this.taken.delete(this.taken.keys().next().value);
    return 0;
  }

  async close() {}
}

// The same limit, counted in Redis so that two servers share it.
const TAKE_SLOT = `
redis.call('ZREMRANGEBYSCORE', KEYS[1], 0, ARGV[1] - ARGV[3])
if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[2]) then
  local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')[2]
  return oldest + ARGV[3] - ARGV[1]
end
redis.call('ZADD', KEYS[1], ARGV[1], ARGV[4])
redis.call('PEXPIRE', KEYS[1], ARGV[3])
return 0`;

export class RedisBus extends LocalBus {
  static async connect(url) {
    const bus = new RedisBus();
    const options = { url, disableOfflineQueue: true, socket: { reconnectStrategy: (tries) => Math.min(tries * 200, 3000) } };
    bus.publisher = createClient(options);
    bus.subscriber = createClient(options);
    for (const client of [bus.publisher, bus.subscriber]) {
      client.on('error', (error) => console.error('Redis:', error.message));
    }
    await Promise.all([bus.publisher.connect(), bus.subscriber.connect()]);
    return bus;
  }

  onMessage(handler) {
    return this.subscriber.subscribe(CHANNEL, (text) => {
      const message = JSON.parse(text);
      if (message.from !== this.id) handler(message);
    });
  }

  // If Redis is down the message is lost, but no ball is: the other server finds it in
  // the database when it tries to bowl the same number.
  send(kind, data) {
    this.publisher.publish(CHANNEL, JSON.stringify({ from: this.id, kind, data }))
      .catch((error) => console.error('Redis send failed:', error.message));
  }

  async takeSlot(key, limit, windowMs) {
    try {
      const wait = await this.publisher.eval(TAKE_SLOT, {
        keys: [`limit:${key}`],
        arguments: [String(Date.now()), String(limit), String(windowMs), randomUUID()],
      });
      return Number(wait);
    } catch {
      return super.takeSlot(key, limit, windowMs);
    }
  }

  async close() {
    await Promise.allSettled([this.publisher.close(), this.subscriber.close()]);
  }
}

export const createBus = (redisUrl) => (redisUrl ? RedisBus.connect(redisUrl) : new LocalBus());
