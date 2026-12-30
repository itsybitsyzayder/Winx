import { Router } from 'express';
import multer from 'multer';
import { env } from '../config/env.js';
import { authenticate } from '../middleware/authenticate.js';
import { DocumentError } from '../services/documents/fileValidation.js';
import { defaultDocumentService } from '../services/documents/documentService.js';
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
  if (err instanceof multer.MulterError) {
    const isTooLarge = err.code === 'LIMIT_FILE_SIZE';
    return res.status(isTooLarge ? 413 : 400).json({
      error: {
        code: isTooLarge ? 'FILE_TOO_LARGE' : 'UPLOAD_ERROR',
        message: isTooLarge
          ? 'Uploaded file exceeds the server maximum file-size limit.'
          : err.message,
      },
    });
  }
  return res.status(500).json({
    error: {
      code: 'DOCUMENT_ERROR',
      message: 'An unexpected error occurred while processing the document request.',
    },
  });
}

export function createDocumentsRoutes({
  authMiddleware = authenticate,
  documentService = defaultDocumentService,
  indexingService = defaultIndexingService,
  maxFileSizeBytes = env.maxUploadFileSizeBytes,
} = {}) {
  const router = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxFileSizeBytes },
  });

  function optionalFileUpload(req, res, next) {
    const contentType = req.headers['content-type'] ?? '';
    if (contentType.includes('multipart/form-data')) {
      return upload.single('file')(req, res, (err) => {
        if (err) return sendError(res, err);
        return next();
      });
    }
    return next();
  }

  // POST /api/documents
  // Accepts either multipart/form-data (file upload) or JSON (direct text/Markdown document).
  router.post('/', authMiddleware, optionalFileUpload, async (req, res) => {
    try {
      const contentType = req.headers['content-type'] ?? '';
      const isMultipart = contentType.includes('multipart/form-data');

      if (isMultipart) {
        const { projectId, title, description, documentType } = req.body ?? {};
        const document = await documentService.uploadDocument({
          userId: req.user.id,
          projectId: projectId || null,
          title,
          description,
          documentType,
          file: req.file,
        });
        if (indexingService && document.processing_status === 'completed') {
          await indexingService
            .indexDocument({ userId: req.user.id, documentId: document.id })
            .catch(() => {});
        }
        return res.status(201).json({ document });
      }

      const { projectId, title, description, documentType, content } = req.body ?? {};
      const document = await documentService.createTextDocument({
        userId: req.user.id,
        projectId: projectId || null,
        title,
        description,
        documentType,
        content,
      });
      if (indexingService && typeof content === 'string' && content.trim()) {
        await indexingService
          .indexDocument({ userId: req.user.id, documentId: document.id })
          .catch(() => {});
      }
      return res.status(201).json({ document });
    } catch (err) {
      return sendError(res, err);
    }
  });

  // GET /api/documents
  router.get('/', authMiddleware, async (req, res) => {
    try {
      const { projectId, documentType, q = '', limit, offset } = req.query;
      const result = await documentService.listDocuments({
        userId: req.user.id,
        projectId: projectId ? String(projectId) : null,
        documentType: documentType ? String(documentType) : null,
        query: String(q),
        limit,
        offset,
      });
      return res.json(result);
    } catch (err) {
      return sendError(res, err);
    }
  });

  // GET /api/documents/:documentId
  router.get('/:documentId', authMiddleware, async (req, res) => {
    try {
      const document = await documentService.getDocument({
        userId: req.user.id,
        documentId: req.params.documentId,
      });
      return res.json({ document });
    } catch (err) {
      return sendError(res, err);
    }
  });

  // PATCH /api/documents/:documentId
  router.patch('/:documentId', authMiddleware, async (req, res) => {
    try {
      const { title, description, documentType, projectId, content } = req.body ?? {};
      const document = await documentService.updateDocument({
        userId: req.user.id,
        documentId: req.params.documentId,
        title,
        description,
        documentType,
        projectId,
        content,
      });
      // Re-index only when content actually changed (avoid unnecessary re-indexing for metadata edits).
      if (indexingService && content !== undefined) {
        await indexingService
          .indexDocument({ userId: req.user.id, documentId: document.id })
          .catch(() => {});
      }
      return res.json({ document });
    } catch (err) {
      return sendError(res, err);
    }
  });

  // DELETE /api/documents/:documentId
  router.delete('/:documentId', authMiddleware, async (req, res) => {
    try {
      const result = await documentService.deleteDocument({
        userId: req.user.id,
        documentId: req.params.documentId,
      });
      return res.json(result);
    } catch (err) {
      return sendError(res, err);
    }
  });

  // GET /api/documents/:documentId/download
  router.get('/:documentId/download', authMiddleware, async (req, res) => {
    try {
      const result = await documentService.getDownloadUrl({
        userId: req.user.id,
        documentId: req.params.documentId,
      });
      return res.json(result);
    } catch (err) {
      return sendError(res, err);
    }
  });

  // POST /api/documents/:documentId/reprocess
  router.post('/:documentId/reprocess', authMiddleware, async (req, res) => {
    try {
      const document = await documentService.reprocessDocument({
        userId: req.user.id,
        documentId: req.params.documentId,
      });
      return res.json({ document });
    } catch (err) {
      return sendError(res, err);
    }
  });

  return router;
}

export default createDocumentsRoutes();
