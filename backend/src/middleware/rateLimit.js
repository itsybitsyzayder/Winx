// Lightweight in-memory sliding-window rate limiter for single-instance deployment (Render).
// Limitation: In-memory counters reset on server restart and are not shared across horizontally
// scaled replicas. Appropriate for Winx's private single-user architecture.

export function createRateLimiter({
  windowMs = 60_000,
  maxRequests = 120,
  message = 'Too many requests. Please wait a moment and try again.',
  keyGenerator = (req) => req.user?.id || req.ip || 'anonymous',
} = {}) {
  const hits = new Map();

  // Periodic cleanup to prevent unbounded memory growth
  const cleanupTimer = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, timestamps] of hits.entries()) {
      const fresh = timestamps.filter((t) => t > cutoff);
      if (fresh.length === 0) hits.delete(key);
      else hits.set(key, fresh);
    }
  }, Math.max(windowMs, 30_000));
  if (typeof cleanupTimer.unref === 'function') {
    cleanupTimer.unref();
  }

  return function rateLimitMiddleware(req, res, next) {
    const now = Date.now();
    const cutoff = now - windowMs;
    const key = keyGenerator(req);

    const existing = hits.get(key) || [];
    const recent = existing.filter((t) => t > cutoff);

    if (recent.length >= maxRequests) {
      const oldestInWindow = recent[0] || now;
      const retryAfterSec = Math.max(1, Math.ceil((oldestInWindow + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message,
          retryAfterSeconds: retryAfterSec,
        },
      });
    }

    recent.push(now);
    hits.set(key, recent);
    return next();
  };
}
