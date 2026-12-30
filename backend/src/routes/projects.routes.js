import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import {
  ProjectError,
  defaultProjectService,
} from '../services/projects/projectService.js';
import { DocumentError } from '../services/documents/fileValidation.js';
import { defaultChapterService } from '../services/documents/chapterService.js';

function sendError(res, err) {
  if (err instanceof ProjectError || err instanceof DocumentError) {
    return res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
      },
    });
  }
  return res.status(500).json({
    error: {
      code: 'PROJECT_ERROR',
      message: 'An unexpected error occurred while processing the project request.',
    },
  });
}

export function createProjectsRoutes({
  authMiddleware = authenticate,
  projectService = defaultProjectService,
  chapterService = defaultChapterService,
} = {}) {
  const router = Router();

  // POST /api/projects
  router.post('/', authMiddleware, async (req, res) => {
    try {
      const { name, description, instructions, instructionsEnabled, metadata } = req.body ?? {};
      const project = await projectService.createProject({
        userId: req.user.id,
        name,
        description,
        instructions,
        instructionsEnabled,
        metadata,
      });
      return res.status(201).json({ project });
    } catch (err) {
      return sendError(res, err);
    }
  });

  // GET /api/projects
  router.get('/', authMiddleware, async (req, res) => {
    try {
      const { archived = 'false', limit, offset } = req.query;
      const result = await projectService.listProjects({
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

  // GET /api/projects/:projectId
  router.get('/:projectId', authMiddleware, async (req, res) => {
    try {
      const project = await projectService.getProject({
        userId: req.user.id,
        projectId: req.params.projectId,
      });
      return res.json({ project });
    } catch (err) {
      return sendError(res, err);
    }
  });

  // PATCH /api/projects/:projectId
  router.patch('/:projectId', authMiddleware, async (req, res) => {
    try {
      const { name, description, instructions, instructionsEnabled, metadata } = req.body ?? {};
      const project = await projectService.updateProject({
        userId: req.user.id,
        projectId: req.params.projectId,
        name,
        description,
        instructions,
        instructionsEnabled,
        metadata,
      });
      return res.json({ project });
    } catch (err) {
      return sendError(res, err);
    }
  });

  // GET /api/projects/:projectId/instructions
  router.get('/:projectId/instructions', authMiddleware, async (req, res) => {
    try {
      const result = await projectService.getProjectInstructions({
        userId: req.user.id,
        projectId: req.params.projectId,
      });
      return res.json({ projectInstructions: result });
    } catch (err) {
      return sendError(res, err);
    }
  });

  // PUT /api/projects/:projectId/instructions
  router.put('/:projectId/instructions', authMiddleware, async (req, res) => {
    try {
      const { instructions = '', isEnabled = true } = req.body ?? {};
      const result = await projectService.setProjectInstructions({
        userId: req.user.id,
        projectId: req.params.projectId,
        instructions,
        isEnabled,
      });
      return res.json({ projectInstructions: result });
    } catch (err) {
      return sendError(res, err);
    }
  });

  // PATCH /api/projects/:projectId/instructions
  router.patch('/:projectId/instructions', authMiddleware, async (req, res) => {
    try {
      const { instructions, isEnabled } = req.body ?? {};
      const result = await projectService.updateProjectInstructions({
        userId: req.user.id,
        projectId: req.params.projectId,
        instructions,
        isEnabled,
      });
      return res.json({ projectInstructions: result });
    } catch (err) {
      return sendError(res, err);
    }
  });

  // DELETE /api/projects/:projectId/instructions
  router.delete('/:projectId/instructions', authMiddleware, async (req, res) => {
    try {
      const result = await projectService.deleteProjectInstructions({
        userId: req.user.id,
        projectId: req.params.projectId,
      });
      return res.json(result);
    } catch (err) {
      return sendError(res, err);
    }
  });

  // POST /api/projects/:projectId/archive
  router.post('/:projectId/archive', authMiddleware, async (req, res) => {
    try {
      const project = await projectService.archiveProject({
        userId: req.user.id,
        projectId: req.params.projectId,
      });
      return res.json({ project });
    } catch (err) {
      return sendError(res, err);
    }
  });

  // POST /api/projects/:projectId/restore
  router.post('/:projectId/restore', authMiddleware, async (req, res) => {
    try {
      const project = await projectService.restoreProject({
        userId: req.user.id,
        projectId: req.params.projectId,
      });
      return res.json({ project });
    } catch (err) {
      return sendError(res, err);
    }
  });

  // DELETE /api/projects/:projectId
  router.delete('/:projectId', authMiddleware, async (req, res) => {
    try {
      const result = await projectService.deleteProject({
        userId: req.user.id,
        projectId: req.params.projectId,
      });
      return res.json(result);
    } catch (err) {
      return sendError(res, err);
    }
  });

  // GET /api/projects/:projectId/conversations
  router.get('/:projectId/conversations', authMiddleware, async (req, res) => {
    try {
      const { archived = 'false', limit, offset } = req.query;
      const result = await projectService.listProjectConversations({
        userId: req.user.id,
        projectId: req.params.projectId,
        archived,
        limit,
        offset,
      });
      return res.json(result);
    } catch (err) {
      return sendError(res, err);
    }
  });

  // POST /api/projects/:projectId/chapters
  router.post('/:projectId/chapters', authMiddleware, async (req, res) => {
    try {
      const { title, chapterNumber, content, status, sortOrder } = req.body ?? {};
      const chapter = await chapterService.createChapter({
        userId: req.user.id,
        projectId: req.params.projectId,
        title,
        chapterNumber,
        content,
        status,
        sortOrder,
      });
      return res.status(201).json({ chapter });
    } catch (err) {
      return sendError(res, err);
    }
  });

  // GET /api/projects/:projectId/chapters
  router.get('/:projectId/chapters', authMiddleware, async (req, res) => {
    try {
      const { q = '', limit, offset } = req.query;
      const result = await chapterService.listChapters({
        userId: req.user.id,
        projectId: req.params.projectId,
        query: String(q),
        limit,
        offset,
      });
      return res.json(result);
    } catch (err) {
      return sendError(res, err);
    }
  });

  // POST /api/projects/:projectId/chapters/reorder
  router.post('/:projectId/chapters/reorder', authMiddleware, async (req, res) => {
    try {
      const { chapterIds } = req.body ?? {};
      const result = await chapterService.reorderChapters({
        userId: req.user.id,
        projectId: req.params.projectId,
        chapterIds,
      });
      return res.json(result);
    } catch (err) {
      return sendError(res, err);
    }
  });

  return router;
}

export default createProjectsRoutes();
