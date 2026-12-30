// Manual connectivity check: `npm run check:supabase` (from backend/).
// Verifies that SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are valid by making
// one lightweight Auth admin request. It needs no database tables and prints
// no secrets.
import { getSupabase } from '../src/config/supabase.js';

try {
  const supabase = getSupabase();
  const { error } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1 });

  if (error) {
    console.error(`Supabase connection FAILED: ${error.message}`);
    process.exit(1);
  }

  console.log('Supabase connection OK (service-role credentials accepted).');
} catch (err) {
  console.error(`Supabase connection FAILED: ${err.message}`);
  process.exit(1);
}
