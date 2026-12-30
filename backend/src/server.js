// Entry point: starts the HTTP server with cloud-ready host binding and graceful shutdown.
import app from './app.js';
import { env } from './config/env.js';
import { isSupabaseConfigured } from './config/supabase.js';

const HOST = '0.0.0.0';

const server = app.listen(env.port, HOST, () => {
  console.log(`[winx-backend] Running in ${env.nodeEnv} mode on http://${HOST}:${env.port}`);
  console.log(`[winx-backend] Health check: /api/health`);

  if (!isSupabaseConfigured) {
    console.warn(
      '[winx-backend] Supabase is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in environment variables.',
    );
  }

  if (!env.ownerUserId) {
    console.warn(
      '[winx-backend] OWNER_USER_ID is not set. Protected endpoints will fail closed (503) until configured.',
    );
  }
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`[winx-backend] Port ${env.port} is already in use.`);
  } else {
    console.error('[winx-backend] Server startup error:', err.message);
  }
  process.exit(1);
});

let shuttingDown = false;
function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[winx-backend] Received ${signal}. Closing HTTP server gracefully…`);

  server.close((err) => {
    if (err) {
      console.error('[winx-backend] Error during shutdown:', err.message);
      process.exit(1);
    }
    console.log('[winx-backend] HTTP server closed cleanly.');
    process.exit(0);
  });

  // Force exit if active SSE streams or connections do not close within 10 seconds
  const forceTimer = setTimeout(() => {
    console.warn('[winx-backend] Forced exit after 10s shutdown timeout.');
    process.exit(1);
  }, 10_000);
  if (typeof forceTimer.unref === 'function') {
    forceTimer.unref();
  }
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

process.on('unhandledRejection', (reason) => {
  const msg = reason instanceof Error ? reason.message : String(reason);
  console.error('[winx-backend] Unhandled promise rejection:', msg);
});

process.on('uncaughtException', (err) => {
  console.error('[winx-backend] Uncaught exception:', err?.message || 'Unknown error');
  gracefulShutdown('uncaughtException');
});
