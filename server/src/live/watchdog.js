// Tells us when the match has stopped for no good reason. If the database is down, the
// match is right to wait, so that time doesn't count and a restart wouldn't help.
export function createWatchdog({ match, pingDatabase, limitMs = 60_000, now = Date.now }) {
  let waitingSince = now();

  return async function isStuck() {
    try {
      await pingDatabase();
    } catch {
      waitingSince = now();
      return false;
    }
    return now() - Math.max(waitingSince, match.lastBallAt ?? 0) > limitMs;
  };
}
