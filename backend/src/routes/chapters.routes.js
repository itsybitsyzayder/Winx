import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { DocumentError } from '../services/documents/fileValidation.js';
import { defaultChapterService } from '../services/documents/chapterService.js';
import { defaultIndexingService } from '../services/retrieval/indexingService.js';

function sendError(res, err) {
  if (err instanceof DocumentError) {
    return res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
      },
    });
  }
  return res.status(500).json({
    error: {
      code: 'CHAPTER_ERROR',
      message: 'An unexpected error occurred while processing the chapter request.',
    },
  });
}

export function createChaptersRoutes({
  authMiddleware = authenticate,
  chapterService = defaultChapterService,
  indexingService = defaultIndexingService,
} = {}) {
  const router = Router();

  // GET /api/chapters/:chapterId
  router.get('/:chapterId', authMiddleware, async (req, res) => {
    try {
      const chapter = await chapterService.getChapter({
        userId: req.user.id,
        chapterId: req.params.chapterId,
      });
      return res.json({ chapter });
    } catch (err) {
      return sendError(res, err);
    }
  });

  // PATCH /api/chapters/:chapterId
  router.patch('/:chapterId', authMiddleware, async (req, res) => {
    try {
      const { title, chapterNumber, content, status, sortOrder } = req.body ?? {};
      const chapter = await chapterService.updateChapter({
        userId: req.user.id,
        chapterId: req.params.chapterId,
        title,
        chapterNumber,
        content,
        status,
        sortOrder,
      });
      if (indexingService && content !== undefined) {
        await indexingService
          .indexChapter({ userId: req.user.id, chapterId: chapter.id })
          .catch(() => {});
      }
      return res.json({ chapter });
    } catch (err) {
      return sendError(res, err);
    }
  });

  // DELETE /api/chapters/:chapterId
  router.delete('/:chapterId', authMiddleware, async (req, res) => {
    try {
      const result = await chapterService.deleteChapter({
        userId: req.user.id,
        chapterId: req.params.chapterId,
      });
      return res.json(result);
    } catch (err) {
      return sendError(res, err);
    }
  });

  return router;
}

export default createChaptersRoutes();
