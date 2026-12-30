// Entry point: starts the HTTP server.
import app from './app.js';
import { env } from './config/env.js';
import { isSupabaseConfigured } from './config/supabase.js';

const server = app.listen(env.port, () => {
  console.log(`[winx-backend] Running in ${env.nodeEnv} mode on http://localhost:${env.port}`);
  console.log(`[winx-backend] Health check: http://localhost:${env.port}/api/health`);

  if (!isSupabaseConfigured) {
    console.warn(
      '[winx-backend] Supabase is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env',
    );
  }
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`[winx-backend] Port ${env.port} is already in use. Change PORT in backend/.env.`);
  } else {
    console.error('[winx-backend] Server error:', err);
  }
  process.exit(1);
});
