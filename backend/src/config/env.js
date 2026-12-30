// Loads environment variables from backend/.env and exposes them as one
// config object. Import `env` from here instead of reading process.env
// directly elsewhere in the code.
import dotenv from 'dotenv';

dotenv.config({ quiet: true });

const port = Number.parseInt(process.env.PORT ?? '5000', 10);

if (Number.isNaN(port)) {
  throw new Error(`Invalid PORT value: "${process.env.PORT}"`);
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port,
  frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:5173',

  supabaseUrl: process.env.SUPABASE_URL ?? '',
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY ?? '',
  // Secret: bypasses Row Level Security. Backend only, never send to the browser.
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',
};

export const isProduction = env.nodeEnv === 'production';
