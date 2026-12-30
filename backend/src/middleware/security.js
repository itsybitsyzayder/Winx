// Security headers and strict CORS origin allowlist for Phase 12 production hardening.
import { env, isProduction } from '../config/env.js';

export function parseAllowedOrigins(rawOrigins = env.frontendUrl) {
  return String(rawOrigins || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

export function createCorsOptions({ rawOrigins = env.frontendUrl } = {}) {
  const allowed = new Set(parseAllowedOrigins(rawOrigins));

  return {
    origin(origin, callback) {
      // Allow non-browser requests (e.g., Render health checks, server-to-server, curl)
      if (!origin) return callback(null, true);
      const normalized = origin.replace(/\/+$/, '');
      if (allowed.has(normalized)) {
        return callback(null, true);
      }
      const err = new Error('Origin not allowed by CORS policy.');
      err.status = 403;
      return callback(err, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'Accept'],
    exposedHeaders: ['Content-Disposition'],
    credentials: false,
    maxAge: 600,
  };
}

export function securityHeadersMiddleware(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  if (isProduction) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}
