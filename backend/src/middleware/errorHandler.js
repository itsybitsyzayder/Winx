import crypto from 'node:crypto';
import { isProduction } from '../config/env.js';

// Handles requests that did not match any route.
export function notFoundHandler(req, res) {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: `Route not found: ${req.method} ${req.originalUrl}`,
    },
  });
}

// Central error handler. Express recognizes it by its four arguments.
// Never logs Authorization headers, API keys, passwords, or private user payloads.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  const status = err?.status ?? err?.statusCode ?? 500;
  const isServerError = status >= 500;
  const errorId = isServerError ? crypto.randomBytes(4).toString('hex') : undefined;

  if (isServerError) {
    // Log only safe operational context (never headers, tokens, or request body)
    console.error(
      `[winx-error] id=${errorId} ${req.method} ${req.path} status=${status} msg=${err?.message || 'Unexpected error'}`,
    );
  }

  res.status(status).json({
    error: {
      code: err?.code || (isServerError ? 'INTERNAL_SERVER_ERROR' : 'REQUEST_ERROR'),
      ...(errorId ? { errorId } : {}),
      // Hide internal details and stack traces of server errors in production.
      message:
        isServerError && isProduction
          ? 'An internal server error occurred. Please try again later.'
          : err?.message || 'Request failed.',
    },
  });
}
