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
      code: 'INSTRUCTIONS_ERROR',
      message: 'An unexpected error occurred while processing global instructions.',
    },
  });
}

export function createInstructionsRoutes({
  authMiddleware = authenticate,
  personalizationService = defaultPersonalizationService,
} = {}) {
  const router = Router();

  // GET /api/instructions
  router.get('/', authMiddleware, async (req, res) => {
    try {
      const instructions = await personalizationService.getGlobalInstructions({
        userId: req.user.id,
      });
      return res.json({ instructions });
    } catch (err) {
      return sendError(res, err);
    }
  });

  // PUT /api/instructions
  router.put('/', authMiddleware, async (req, res) => {
    try {
      const { instructions = '', isEnabled = true, metadata } = req.body ?? {};
      const saved = await personalizationService.setGlobalInstructions({
        userId: req.user.id,
        instructions,
        isEnabled,
        metadata,
      });
      return res.json({ instructions: saved });
    } catch (err) {
      return sendError(res, err);
    }
  });

  // PATCH /api/instructions
  router.patch('/', authMiddleware, async (req, res) => {
    try {
      const { instructions, isEnabled, metadata } = req.body ?? {};
      const saved = await personalizationService.updateGlobalInstructions({
        userId: req.user.id,
        instructions,
        isEnabled,
        metadata,
      });
      return res.json({ instructions: saved });
    } catch (err) {
      return sendError(res, err);
    }
  });

  // DELETE /api/instructions
  router.delete('/', authMiddleware, async (req, res) => {
    try {
      const result = await personalizationService.deleteGlobalInstructions({
        userId: req.user.id,
      });
      return res.json(result);
    } catch (err) {
      return sendError(res, err);
    }
  });

  return router;
}

export default createInstructionsRoutes();
