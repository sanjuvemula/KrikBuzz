// Local start. Uses .env if there is one, and a temporary database if MONGODB_URI is empty.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
process.env.JWT_SECRET ||= 'only-for-local-development';

if (!process.env.MONGODB_URI) {
  const { MongoMemoryServer } = await import('mongodb-memory-server');
  console.log('No MONGODB_URI, so starting a temporary database (the first run downloads it)...');
  process.env.MONGODB_URI = (await MongoMemoryServer.create()).getUri('krikbuzz');
  const { addSampleFans } = await import('./sampleFans.js');
  await addSampleFans(process.env.MONGODB_URI);
}
await import('../src/index.js');
