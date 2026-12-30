import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import {
  ConversationError,
  defaultConversationService,
} from '../services/conversations/conversationService.js';
import {
  ProjectError,
  defaultProjectService,
} from '../services/projects/projectService.js';
import {
  SUPPORTED_EXPORT_FORMATS,
  formatConversationExport,
} from '../services/writing/exportService.js';

function sendError(res, err) {
  if (err instanceof ConversationError || err instanceof ProjectError) {
    return res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
      },
    });
  }
  return res.status(500).json({
    error: {
      code: 'CONVERSATION_ERROR',
      message: 'An unexpected error occurred while processing the conversation request.',
    },
  });
}

export function createConversationsRoutes({
  authMiddleware = authenticate,
  conversationService = defaultConversationService,
  projectService = defaultProjectService,
} = {}) {
  const router = Router();

  // POST /api/conversations
  router.post('/', authMiddleware, async (req, res) => {
    try {
      const { title, projectId = null, metadata } = req.body ?? {};
      const conversation = await conversationService.createConversation({
        userId: req.user.id,
        title,
        titleIsCustom: Boolean(typeof title === 'string' && title.trim().length > 0),
        projectId,
        metadata,
      });
      return res.status(201).json({ conversation });
    } catch (err) {
      return sendError(res, err);
    }
  });

  // GET /api/conversations
  router.get('/', authMiddleware, async (req, res) => {
    try {
      const { archived = 'false', limit, offset } = req.query;
      const result = await conversationService.listConversations({
        userId: req.user.id,
        archived,
        limit,
        offset,
      });
      return res.json(result);
    } catch (err) {
      return sendError(res, err);
    }
  });

  // GET /api/conversations/search  (must come before /:conversationId)
  router.get('/search', authMiddleware, async (req, res) => {
    try {
      const { q = '', limit } = req.query;
      const result = await conversationService.searchConversations({
        userId: req.user.id,
        query: String(q),
        limit,
      });
      return res.json(result);
    } catch (err) {
      return sendError(res, err);
    }
  });

  // GET /api/conversations/:conversationId
  router.get('/:conversationId', authMiddleware, async (req, res) => {
    try {
      const { limit, offset } = req.query;
      const result = await conversationService.getConversationWithMessages({
        userId: req.user.id,
        conversationId: req.params.conversationId,
        limit,
        offset,
      });
      return res.json(result);
    } catch (err) {
      return sendError(res, err);
    }
  });

  // PATCH /api/conversations/:conversationId
  router.patch('/:conversationId', authMiddleware, async (req, res) => {
    try {
      const { title } = req.body ?? {};
      const conversation = await conversationService.renameConversation({
        userId: req.user.id,
        conversationId: req.params.conversationId,
        title,
      });
      return res.json({ conversation });
    } catch (err) {
      return sendError(res, err);
    }
  });

  // POST /api/conversations/:conversationId/archive
  router.post('/:conversationId/archive', authMiddleware, async (req, res) => {
    try {
      const conversation = await conversationService.archiveConversation({
        userId: req.user.id,
        conversationId: req.params.conversationId,
      });
      return res.json({ conversation });
    } catch (err) {
      return sendError(res, err);
    }
  });

  // POST /api/conversations/:conversationId/unarchive
  router.post('/:conversationId/unarchive', authMiddleware, async (req, res) => {
    try {
      const conversation = await conversationService.unarchiveConversation({
        userId: req.user.id,
        conversationId: req.params.conversationId,
      });
      return res.json({ conversation });
    } catch (err) {
      return sendError(res, err);
    }
  });

  // PATCH /api/conversations/:conversationId/project
  router.patch('/:conversationId/project', authMiddleware, async (req, res) => {
    try {
      const { projectId = null } = req.body ?? {};
      const conversation = await projectService.assignConversationToProject({
        userId: req.user.id,
        conversationId: req.params.conversationId,
        projectId,
      });
      return res.json({ conversation });
    } catch (err) {
      return sendError(res, err);
    }
  });

  // PATCH /api/conversations/:conversationId/messages/:messageId
  // ChatGPT-style edit: updates user message & removes all subsequent messages in this conversation.
  router.patch('/:conversationId/messages/:messageId', authMiddleware, async (req, res) => {
    try {
      const { content } = req.body ?? {};
      const result = await conversationService.editMessageAndTruncate({
        userId: req.user.id,
        conversationId: req.params.conversationId,
        messageId: req.params.messageId,
        content,
      });
      return res.json(result);
    } catch (err) {
      return sendError(res, err);
    }
  });

  // DELETE /api/conversations/:conversationId/messages/:messageId
  router.delete('/:conversationId/messages/:messageId', authMiddleware, async (req, res) => {
    try {
      const result = await conversationService.deleteMessage({
        userId: req.user.id,
        conversationId: req.params.conversationId,
        messageId: req.params.messageId,
      });
      return res.json(result);
    } catch (err) {
      return sendError(res, err);
    }
  });

  // POST /api/conversations/:conversationId/messages/:messageId/feedback
  router.post('/:conversationId/messages/:messageId/feedback', authMiddleware, async (req, res) => {
    try {
      const { rating, reason = '' } = req.body ?? {};
      const feedback = await conversationService.setMessageFeedback({
        userId: req.user.id,
        conversationId: req.params.conversationId,
        messageId: req.params.messageId,
        rating,
        reason,
      });
      return res.json({ feedback });
    } catch (err) {
      return sendError(res, err);
    }
  });

  // GET /api/conversations/:conversationId/feedback
  router.get('/:conversationId/feedback', authMiddleware, async (req, res) => {
    try {
      const feedback = await conversationService.listConversationFeedback({
        userId: req.user.id,
        conversationId: req.params.conversationId,
      });
      return res.json({ feedback });
    } catch (err) {
      return sendError(res, err);
    }
  });

  // GET /api/conversations/:conversationId/export?format=md|txt
  router.get('/:conversationId/export', authMiddleware, async (req, res) => {
    try {
      const format = String(req.query.format || 'md').toLowerCase();
      if (!SUPPORTED_EXPORT_FORMATS.includes(format)) {
        return res.status(400).json({
          error: {
            code: 'UNSUPPORTED_EXPORT_FORMAT',
            message: `Unsupported export format "${format}". Supported formats: ${SUPPORTED_EXPORT_FORMATS.join(', ')}.`,
          },
        });
      }
      const { conversation, messages } = await conversationService.getConversationWithMessages({
        userId: req.user.id,
        conversationId: req.params.conversationId,
        limit: 200,
        offset: 0,
      });
      const exported = formatConversationExport({ conversation, messages, format });
      res.setHeader('Content-Type', exported.mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
      return res.send(exported.content);
    } catch (err) {
      return sendError(res, err);
    }
  });

  // DELETE /api/conversations/:conversationId
  router.delete('/:conversationId', authMiddleware, async (req, res) => {
    try {
      const result = await conversationService.deleteConversation({
        userId: req.user.id,
        conversationId: req.params.conversationId,
      });
      return res.json(result);
    } catch (err) {
      return sendError(res, err);
    }
  });

  return router;
}

export default createConversationsRoutes();
