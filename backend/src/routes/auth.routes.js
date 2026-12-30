import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';

const router = Router();

// GET /api/auth/me
// Protected endpoint that verifies both the Supabase JWT and single-owner authorization.
router.get('/me', authenticate, (req, res) => {
  res.json({
    authenticated: true,
    authorized: true,
    user: {
      id: req.user.id,
      email: req.user.email,
    },
  });
});

export default router;
