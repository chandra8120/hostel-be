// Validate once during startup, before opening connections or scheduling jobs.
export function loadConfig(env = process.env) {
  const mongodbUri = env.MONGODB_URI?.trim();
  const jwtSecret = env.JWT_SECRET;
  if (!mongodbUri || !jwtSecret?.trim()) {
    throw new Error('MONGODB_URI and JWT_SECRET are required');
  }
  if (env.NODE_ENV === 'production') {
    if (jwtSecret.length < 32 || jwtSecret.startsWith('replace-')) throw new Error('Production JWT_SECRET must be at least 32 characters');
    if (!env.CORS_ORIGINS || env.CORS_ORIGINS.split(',').some(origin => !/^https:\/\/[^\s/]+$/.test(origin.trim()))) throw new Error('Production CORS_ORIGINS must list exact HTTPS origins without trailing slashes');
  }

  const port = env.PORT === undefined ? 4000 : Number(env.PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535');
  }

  const timezone = env.TZ || 'Asia/Kolkata';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
  } catch {
    throw new Error('TZ must be a valid timezone');
  }

  return Object.freeze({ mongodbUri, jwtSecret, port, timezone });
}
