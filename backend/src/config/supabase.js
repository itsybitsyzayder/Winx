// Centralized Supabase client for the backend.
//
// This client uses the SERVICE ROLE key, which bypasses Row Level Security.
// It must only ever be used on the server. Never return this key, or this
// client's raw responses containing secrets, to the frontend.
//
// If credentials are not configured yet, `supabase` is null so the server
// can still start during early development.
import { createClient } from '@supabase/supabase-js';
import { env } from './env.js';

export const isSupabaseConfigured = Boolean(
  env.supabaseUrl && env.supabaseServiceRoleKey,
);

export const supabase = isSupabaseConfigured
  ? createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
      auth: {
        // The backend is stateless: no session storage or token refresh.
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    })
  : null;

// Use this inside features that require Supabase so a missing
// configuration produces a clear error message.
export function getSupabase() {
  if (!supabase) {
    throw new Error(
      'Supabase is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env',
    );
  }
  return supabase;
}
