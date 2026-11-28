// Use a shared edge/Redis limit when scaling horizontally.
export function rateLimit({ limit = 20, windowMs = 15 * 60 * 1000 } = {}) {
  const buckets = new Map();
  let sweepAt = 0;
  return (req, res, next) => {
    const now = Date.now();
    if (now >= sweepAt) {
      for (const [key, bucket] of buckets) if (bucket.until <= now) buckets.delete(key);
      sweepAt = now + 60000;
    }
    let bucket = buckets.get(req.ip);
    if (!bucket || bucket.until <= now) { bucket = { count: 0, until: now + windowMs }; buckets.set(req.ip, bucket); }
    if (++bucket.count > limit) {
      res.set('Retry-After', String(Math.ceil((bucket.until - now) / 1000)));
      return res.status(429).json({ message: 'Too many requests. Please try again later.' });
    }
    next();
  };
}
