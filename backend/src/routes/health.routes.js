import { Router } from 'express';
import { isSupabaseConfigured } from '../config/supabase.js';

const router = Router();

// GET /api/health
// Confirms the backend is running. `supabaseConfigured` only reports whether
// credentials are present; it does not contact Supabase.
router.get('/', (req, res) => {
  res.json({
    status: 'ok',
    service: 'winx-backend',
    timestamp: new Date().toISOString(),
    supabaseConfigured: isSupabaseConfigured,
  });
});

export default router;
