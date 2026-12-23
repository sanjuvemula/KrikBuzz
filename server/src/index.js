import { loadConfig } from './config.js';
import { startServer } from './server.js';

const server = await startServer(loadConfig());
console.log(`Krikbuzz Live is running on http://localhost:${server.port}`);

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, async () => {
    await server.stop();
    process.exit(0);
  });
}
