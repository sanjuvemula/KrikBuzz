import mongoose from 'mongoose';
import { loadConfig } from './config.js';
import { createWatchdog } from './live/watchdog.js';
import { startServer } from './server.js';

const CHECK_EVERY_MS = 10_000;

const server = await startServer(loadConfig());
console.log(`Krikbuzz Live is running on http://localhost:${server.port}`);

// Nobody is watching the server at night. If the match hangs we exit, and Render starts
// us again. The stored balls bring the match back to the same place.
const isStuck = createWatchdog({
  match: server.match,
  pingDatabase: () => mongoose.connection.db.admin().command({ ping: 1 }, { timeoutMS: 5000 }),
});
setInterval(async () => {
  if (!await isStuck()) return;
  console.error('The match has stopped but the database is fine. Restarting.');
  process.exit(1);
}, CHECK_EVERY_MS);

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, async () => {
    await server.stop();
    process.exit(0);
  });
}
