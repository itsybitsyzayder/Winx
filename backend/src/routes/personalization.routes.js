import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { PersonalizationError } from '../services/personalization/personalizationConstants.js';
import { defaultPersonalizationService } from '../services/personalization/personalizationService.js';

function sendError(res, err) {
  if (err instanceof PersonalizationError) {
    return res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
      },
    });
  }
  return res.status(500).json({
    error: {
      code: 'PERSONALIZATION_ERROR',
      message: 'An unexpected error occurred while processing personalization settings.',
    },
  });
}

export function createPersonalizationRoutes({
  authMiddleware = authenticate,
  personalizationService = defaultPersonalizationService,
} = {}) {
  const router = Router();

  // GET /api/personalization
  router.get('/', authMiddleware, async (req, res) => {
    try {
      const settings = await personalizationService.getPersonalizationSettings({
        userId: req.user.id,
      });
      return res.json({ settings });
    } catch (err) {
      return sendError(res, err);
    }
  });

  // PATCH /api/personalization
  router.patch('/', authMiddleware, async (req, res) => {
    try {
      const settings = await personalizationService.updatePersonalizationSettings({
        userId: req.user.id,
        updates: req.body ?? {},
      });
      return res.json({ settings });
    } catch (err) {
      return sendError(res, err);
    }
  });

  return router;
}

export default createPersonalizationRoutes();
