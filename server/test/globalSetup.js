// Starts one database for the whole run. It happens before any test, because the very
// first run downloads MongoDB, which takes longer than a test is allowed to.
export default async function setup() {
  if (process.env.MONGODB_TEST_URL) return undefined;
  const { MongoMemoryServer } = await import('mongodb-memory-server');
  const memory = await MongoMemoryServer.create();
  process.env.MONGODB_TEST_URL = memory.getUri('krikbuzz-test');
  return () => memory.stop();
}
