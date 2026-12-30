import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { AiServiceError } from '../services/ai/errors.js';
import {
  KnowledgeError,
  defaultIndexingService,
} from '../services/retrieval/indexingService.js';
import { defaultHybridSearchService } from '../services/retrieval/hybridSearchService.js';
import { formatPublicSource } from '../services/retrieval/contextBuilder.js';

function sendError(res, err) {
  if (err instanceof KnowledgeError || err instanceof AiServiceError) {
    return res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
      },
    });
  }
  return res.status(500).json({
    error: {
      code: 'KNOWLEDGE_ERROR',
      message: 'An unexpected error occurred while processing the knowledge request.',
    },
  });
}

export function createKnowledgeRoutes({
  authMiddleware = authenticate,
  indexingService = defaultIndexingService,
  hybridSearchService = defaultHybridSearchService,
} = {}) {
  const router = Router();

  // POST /api/knowledge/documents/:documentId/index
  router.post('/documents/:documentId/index', authMiddleware, async (req, res) => {
    try {
      const result = await indexingService.indexDocument({
        userId: req.user.id,
        documentId: req.params.documentId,
        force: Boolean(req.body?.force),
      });
      return res.json(result);
    } catch (err) {
      return sendError(res, err);
    }
  });

  // POST /api/knowledge/chapters/:chapterId/index
  router.post('/chapters/:chapterId/index', authMiddleware, async (req, res) => {
    try {
      const result = await indexingService.indexChapter({
        userId: req.user.id,
        chapterId: req.params.chapterId,
        force: Boolean(req.body?.force),
      });
      return res.json(result);
    } catch (err) {
      return sendError(res, err);
    }
  });

  // POST /api/knowledge/sources/:sourceId/reindex
  router.post('/sources/:sourceId/reindex', authMiddleware, async (req, res) => {
    try {
      const sourceType = req.body?.sourceType ?? null;
      const result = await indexingService.reindexSource({
        userId: req.user.id,
        sourceId: req.params.sourceId,
        sourceType,
      });
      return res.json(result);
    } catch (err) {
      return sendError(res, err);
    }
  });

  // GET /api/knowledge/sources/:sourceId/status
  router.get('/sources/:sourceId/status', authMiddleware, async (req, res) => {
    try {
      const sourceType = req.query.sourceType ? String(req.query.sourceType) : null;
      const status = await indexingService.getSourceStatus({
        userId: req.user.id,
        sourceId: req.params.sourceId,
        sourceType,
      });
      return res.json(status);
    } catch (err) {
      return sendError(res, err);
    }
  });

  // DELETE /api/knowledge/sources/:sourceId/index
  // Removes indexed chunks ONLY; preserves the original document or chapter.
  router.delete('/sources/:sourceId/index', authMiddleware, async (req, res) => {
    try {
      const sourceType = req.query.sourceType ? String(req.query.sourceType) : null;
      const result = await indexingService.deleteSourceIndex({
        userId: req.user.id,
        sourceId: req.params.sourceId,
        sourceType,
      });
      return res.json(result);
    } catch (err) {
      return sendError(res, err);
    }
  });

  // GET /api/knowledge/stats
  router.get('/stats', authMiddleware, async (req, res) => {
    try {
      const projectId = req.query.projectId ? String(req.query.projectId) : null;
      const stats = await indexingService.getKnowledgeStats({
        userId: req.user.id,
        projectId,
      });
      return res.json(stats);
    } catch (err) {
      return sendError(res, err);
    }
  });

  // POST /api/knowledge/search
  router.post('/search', authMiddleware, async (req, res) => {
    try {
      const { query, projectId = null, limit } = req.body ?? {};
      if (typeof query !== 'string' || !query.trim()) {
        return res.status(400).json({
          error: {
            code: 'EMPTY_QUERY',
            message: 'Search query must be a non-empty string.',
          },
        });
      }

      const searchResult = await hybridSearchService.search({
        userId: req.user.id,
        projectId,
        query,
        limit,
      });

      return res.json({
        query: searchResult.query,
        projectId: searchResult.projectId,
        mode: searchResult.mode,
        results: searchResult.results.map((item) => ({
          id: item.id,
          content: item.content,
          rrfScore: item.rrfScore,
          similarity: item.similarity,
          source: formatPublicSource(item),
        })),
      });
    } catch (err) {
      return sendError(res, err);
    }
  });

  return router;
}

export default createKnowledgeRoutes();
