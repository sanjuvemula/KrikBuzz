import { sendNotification } from 'web-push';
import { PushSubscription } from '../models/PushSubscription.js';
import { describeBall } from '../../../shared/describe.js';

// The browser gives us an address to send to. We only accept the real push services,
// otherwise anyone could make our server call any website.
const PUSH_HOSTS = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(.+\.)?push\.apple\.com|(.+\.)?notify\.windows\.com)$/;

export function isPushAddress(address) {
  try {
    const url = new URL(address);
    return url.protocol === 'https:' && !url.port && PUSH_HOSTS.test(url.hostname);
  } catch {
    return false;
  }
}

export function createPush({ publicKey, privateKey, contact }, send = sendNotification) {
  const enabled = Boolean(publicKey && privateKey);
  const options = { vapidDetails: { subject: contact, publicKey, privateKey }, TTL: 60, urgency: 'high', timeout: 5000 };

  async function announceWicket(ball) {
    if (!enabled) return;
    const fans = await PushSubscription.find({ matchId: ball.matchId, lastGame: { $gte: ball.game } }).lean();
    const message = JSON.stringify({
      title: `Wicket! ${ball.battingTeam} ${ball.score.runs}/${ball.score.wickets}`,
      body: `${describeBall(ball)}. ${ball.score.overs} overs.`,
    });
    await Promise.allSettled(fans.map(async ({ endpoint, keys }) => {
      try {
        await send({ endpoint, keys }, message, options);
      } catch (error) {
        // 404 and 410 mean the fan turned notifications off.
        if ([404, 410].includes(error.statusCode)) await PushSubscription.deleteOne({ endpoint });
        else console.warn('Wicket alert not sent:', error.statusCode ?? error.message);
      }
    }));
  }

  return { enabled, publicKey, announceWicket };
}
