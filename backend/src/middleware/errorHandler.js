import { isProduction } from '../config/env.js';

// Handles requests that did not match any route.
export function notFoundHandler(req, res) {
  res.status(404).json({
    error: {
      message: `Route not found: ${req.method} ${req.originalUrl}`,
    },
  });
}

// Central error handler. Express recognizes it by its four arguments.
// Errors thrown in route handlers (including async ones in Express 5) end up here.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  // Malformed JSON bodies are client errors, not server errors.
  const status = err.status ?? err.statusCode ?? 500;
  const isServerError = status >= 500;

  if (isServerError) {
    console.error('[error]', err);
  }

  res.status(status).json({
    error: {
      // Hide internal details of server errors in production.
      message: isServerError && isProduction ? 'Internal server error' : err.message,
    },
  });
}
