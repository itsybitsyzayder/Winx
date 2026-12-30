import { Router } from 'express';
import { env } from '../config/env.js';
import { authenticate } from '../middleware/authenticate.js';
import {
  getAvailableModels,
  getProviderConfigStatus,
} from '../services/ai/modelRegistry.js';

export function createAiRoutes({ authMiddleware = authenticate, config = env } = {}) {
  const router = Router();

  // GET /api/ai/models
  // Protected endpoint returning ONLY models whose provider credentials are configured.
  router.get('/models', authMiddleware, (req, res) => {
    const providers = getProviderConfigStatus(config);
    const models = getAvailableModels(config);

    res.json({
      models,
      providers,
      configured: models.length > 0,
      message:
        models.length === 0
          ? 'No AI providers are configured yet. Set OPENAI_API_KEY and/or GEMINI_API_KEY in backend/.env.'
          : null,
    });
  });

  return router;
}

export default createAiRoutes();
