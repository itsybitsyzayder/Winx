import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { MemoryError } from '../services/memory/memoryConstants.js';
import { defaultMemoryService } from '../services/memory/memoryService.js';
import { defaultMemoryExtractionService } from '../services/memory/memoryExtractionService.js';

function sendMemoryError(res, err) {
  if (err instanceof MemoryError) {
    return res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
      },
    });
  }
  return res.status(500).json({
    error: {
      code: 'MEMORY_INTERNAL_ERROR',
      message: 'An unexpected memory error occurred.',
    },
  });
}

export function createMemoriesRoutes({
  authMiddleware = authenticate,
  memoryService = defaultMemoryService,
  extractionService = defaultMemoryExtractionService,
} = {}) {
  const router = Router();

  // GET /api/memories/candidates
  router.get('/candidates', authMiddleware, async (req, res) => {
    try {
      const result = await memoryService.listCandidates({
        userId: req.user.id,
        projectId: req.query.projectId || null,
        limit: req.query.limit,
        offset: req.query.offset,
      });
      return res.json(result);
    } catch (err) {
      return sendMemoryError(res, err);
    }
  });

  // POST /api/memories/search
  router.post('/search', authMiddleware, async (req, res) => {
    try {
      const { query, scopeType, projectId, status, category, limit } = req.body ?? {};
      const result = await memoryService.searchMemories({
        userId: req.user.id,
        query,
        scopeType: scopeType || null,
        projectId: projectId || null,
        status: status || null,
        category: category || null,
        limit,
      });
      return res.json(result);
    } catch (err) {
      return sendMemoryError(res, err);
    }
  });

  // POST /api/memories/extract
  router.post('/extract', authMiddleware, async (req, res) => {
    try {
      const { conversationId, modelId = null, force = false } = req.body ?? {};
      const result = await extractionService.extractFromConversation({
        userId: req.user.id,
        conversationId,
        modelId,
        force: Boolean(force),
      });
      return res.json(result);
    } catch (err) {
      return sendMemoryError(res, err);
    }
  });

  // GET /api/memories
  router.get('/', authMiddleware, async (req, res) => {
    try {
      const result = await memoryService.listMemories({
        userId: req.user.id,
        status: req.query.status || null,
        scopeType: req.query.scopeType || null,
        projectId: req.query.projectId || null,
        category: req.query.category || null,
        q: req.query.q || '',
        limit: req.query.limit,
        offset: req.query.offset,
      });
      return res.json(result);
    } catch (err) {
      return sendMemoryError(res, err);
    }
  });

  // POST /api/memories
  router.post('/', authMiddleware, async (req, res) => {
    try {
      const {
        content,
        scopeType = 'global',
        projectId = null,
        category = 'general_facts',
        memoryType = 'fact',
        confidence = 1.0,
        evidenceType = 'user_stated',
        status = 'approved',
        importance = 3,
        sourceSummary = 'Manual entry',
        source = null,
        metadata = {},
      } = req.body ?? {};

      const result = await memoryService.createMemory({
        userId: req.user.id,
        content,
        scopeType,
        projectId,
        category,
        memoryType,
        confidence,
        evidenceType,
        status,
        importance,
        sourceSummary,
        source,
        metadata,
      });
      return res.status(201).json(result);
    } catch (err) {
      return sendMemoryError(res, err);
    }
  });

  // GET /api/memories/:memoryId
  router.get('/:memoryId', authMiddleware, async (req, res) => {
    try {
      const memory = await memoryService.getMemory({
        userId: req.user.id,
        memoryId: req.params.memoryId,
      });
      return res.json({ memory });
    } catch (err) {
      return sendMemoryError(res, err);
    }
  });

  // PATCH /api/memories/:memoryId
  router.patch('/:memoryId', authMiddleware, async (req, res) => {
    try {
      const memory = await memoryService.updateMemory({
        userId: req.user.id,
        memoryId: req.params.memoryId,
        updates: req.body ?? {},
      });
      return res.json({ memory });
    } catch (err) {
      return sendMemoryError(res, err);
    }
  });

  // DELETE /api/memories/:memoryId
  router.delete('/:memoryId', authMiddleware, async (req, res) => {
    try {
      const result = await memoryService.deleteMemory({
        userId: req.user.id,
        memoryId: req.params.memoryId,
      });
      return res.json(result);
    } catch (err) {
      return sendMemoryError(res, err);
    }
  });

  // POST /api/memories/:memoryId/approve
  router.post('/:memoryId/approve', authMiddleware, async (req, res) => {
    try {
      const { content, category, importance, supersedeMemoryId = null } = req.body ?? {};
      const result = await memoryService.approveMemory({
        userId: req.user.id,
        memoryId: req.params.memoryId,
        content,
        category,
        importance,
        supersedeMemoryId,
      });
      return res.json(result);
    } catch (err) {
      return sendMemoryError(res, err);
    }
  });

  // POST /api/memories/:memoryId/reject
  router.post('/:memoryId/reject', authMiddleware, async (req, res) => {
    try {
      const { reason = '' } = req.body ?? {};
      const memory = await memoryService.rejectMemory({
        userId: req.user.id,
        memoryId: req.params.memoryId,
        reason,
      });
      return res.json({ memory });
    } catch (err) {
      return sendMemoryError(res, err);
    }
  });

  // GET /api/memories/:memoryId/sources
  router.get('/:memoryId/sources', authMiddleware, async (req, res) => {
    try {
      const sources = await memoryService.getMemorySources({
        userId: req.user.id,
        memoryId: req.params.memoryId,
      });
      return res.json({ sources });
    } catch (err) {
      return sendMemoryError(res, err);
    }
  });

  // GET /api/memories/:memoryId/history
  router.get('/:memoryId/history', authMiddleware, async (req, res) => {
    try {
      const history = await memoryService.getMemoryHistory({
        userId: req.user.id,
        memoryId: req.params.memoryId,
      });
      return res.json({ history });
    } catch (err) {
      return sendMemoryError(res, err);
    }
  });

  return router;
}

export default createMemoriesRoutes();
