function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return value;
}

export function loadConfig() {
  const env = process.env;
  return {
    port: Number(env.PORT) || 4000,
    mongoUri: required('MONGODB_URI'),
    jwtSecret: required('JWT_SECRET'),
    redisUrl: env.REDIS_URL,
    ballIntervalMs: Number(env.BALL_INTERVAL_MS) || 2500,
    ai: {
      baseUrl: env.AI_BASE_URL || 'https://api.groq.com/openai/v1',
      apiKey: env.AI_API_KEY,
      model: env.AI_MODEL || 'openai/gpt-oss-20b',
      smartModel: env.AI_SMART_MODEL || env.AI_MODEL || 'openai/gpt-oss-120b',
      dailyBudget: Number(env.AI_DAILY_BUDGET) || 400,
    },
    push: {
      publicKey: env.VAPID_PUBLIC_KEY,
      privateKey: env.VAPID_PRIVATE_KEY,
      contact: env.VAPID_CONTACT || 'mailto:admin@krikbuzz.example',
    },
    testUsers: [
      { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD, name: 'Match Admin', role: 'admin' },
      { email: env.FAN_EMAIL, password: env.FAN_PASSWORD, name: 'Demo Fan', role: 'fan' },
    ],
  };
}
