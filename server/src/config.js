function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return value;
}

export function loadConfig() {
  return {
    port: Number(process.env.PORT) || 4000,
    mongoUri: required('MONGODB_URI'),
    jwtSecret: required('JWT_SECRET'),
    ballIntervalMs: Number(process.env.BALL_INTERVAL_MS) || 2500,
    testUsers: [
      { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD, name: 'Match Admin', role: 'admin' },
      { email: process.env.FAN_EMAIL, password: process.env.FAN_PASSWORD, name: 'Demo Fan', role: 'fan' },
    ],
  };
}
