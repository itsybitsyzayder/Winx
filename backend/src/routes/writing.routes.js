import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { getSupabase } from '../config/supabase.js';
import {
  WRITING_OPERATIONS,
  WritingError,
  defaultWritingToolsService,
} from '../services/writing/writingToolsService.js';
import {
  SUPPORTED_EXPORT_FORMATS,
  formatContentExport,
} from '../services/writing/exportService.js';
import { defaultChapterService } from '../services/documents/chapterService.js';
import { defaultDocumentService } from '../services/documents/documentService.js';
import { DocumentError } from '../services/documents/fileValidation.js';
import { ProjectError } from '../services/projects/projectService.js';

function sendError(res, err) {
  if (err instanceof WritingError || err instanceof DocumentError || err instanceof ProjectError) {
    return res.status(err.status).json({
      error: { code: err.code, message: err.message },
    });
  }
  return res.status(500).json({
    error: {
      code: 'WRITING_INTERNAL_ERROR',
      message: 'An unexpected error occurred while processing the writing request.',
    },
  });
}

export function createWritingRoutes({
  authMiddleware = authenticate,
  writingService = defaultWritingToolsService,
  chapterService = defaultChapterService,
  documentService = defaultDocumentService,
  getClient = () => getSupabase(),
} = {}) {
  const router = Router();

  // GET /api/writing/operations
  router.get('/writing/operations', authMiddleware, (_req, res) => {
    return res.json({ operations: Object.keys(WRITING_OPERATIONS) });
  });

  // POST /api/writing/transform
  router.post('/writing/transform', authMiddleware, async (req, res) => {
    try {
      const {
        operation,
        selectedText,
        surroundingContext = '',
        toneNote = '',
        projectId = null,
        modelId = null,
      } = req.body ?? {};

      const result = await writingService.runWritingOperation({
        userId: req.user.id,
        operation,
        selectedText,
        surroundingContext,
        toneNote,
        projectId,
        modelId,
      });
      return res.json(result);
    } catch (err) {
      return sendError(res, err);
    }
  });

  // ==========================================================================
  // Chapter Version History
  // ==========================================================================
  router.get('/chapters/:chapterId/versions', authMiddleware, async (req, res) => {
    try {
      await chapterService.getChapter({ userId: req.user.id, chapterId: req.params.chapterId });
      const result = await writingService.listVersions({
        userId: req.user.id,
        entityType: 'chapter',
        entityId: req.params.chapterId,
      });
      return res.json(result);
    } catch (err) {
      return sendError(res, err);
    }
  });

  router.post('/chapters/:chapterId/versions', authMiddleware, async (req, res) => {
    try {
      const chapter = await chapterService.getChapter({
        userId: req.user.id,
        chapterId: req.params.chapterId,
      });
      const version = await writingService.createVersionSnapshot({
        userId: req.user.id,
        entityType: 'chapter',
        entityId: chapter.id,
        title: chapter.title,
        content: chapter.content || '',
        versionNote: req.body?.versionNote || 'Manual snapshot',
      });
      return res.status(201).json({ version });
    } catch (err) {
      return sendError(res, err);
    }
  });

  router.post('/chapters/:chapterId/versions/:versionId/restore', authMiddleware, async (req, res) => {
    try {
      const result = await writingService.restoreChapterVersion({
        userId: req.user.id,
        chapterId: req.params.chapterId,
        versionId: req.params.versionId,
      });
      return res.json(result);
    } catch (err) {
      return sendError(res, err);
    }
  });

  // ==========================================================================
  // Chapter & Document Export (.md / .txt)
  // ==========================================================================
  router.get('/chapters/:chapterId/export', authMiddleware, async (req, res) => {
    try {
      const format = String(req.query.format || 'md').toLowerCase();
      if (!SUPPORTED_EXPORT_FORMATS.includes(format)) {
        return res.status(400).json({
          error: {
            code: 'UNSUPPORTED_EXPORT_FORMAT',
            message: `Unsupported export format "${format}". Supported: ${SUPPORTED_EXPORT_FORMATS.join(', ')}.`,
          },
        });
      }
      const chapter = await chapterService.getChapter({
        userId: req.user.id,
        chapterId: req.params.chapterId,
      });
      const exported = formatContentExport({
        title: `Chapter ${chapter.chapter_number} - ${chapter.title}`,
        content: chapter.content || '',
        format,
      });
      res.setHeader('Content-Type', exported.mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
      return res.send(exported.content);
    } catch (err) {
      return sendError(res, err);
    }
  });

  router.get('/documents/:documentId/export', authMiddleware, async (req, res) => {
    try {
      const format = String(req.query.format || 'md').toLowerCase();
      if (!SUPPORTED_EXPORT_FORMATS.includes(format)) {
        return res.status(400).json({
          error: {
            code: 'UNSUPPORTED_EXPORT_FORMAT',
            message: `Unsupported export format "${format}". Supported: ${SUPPORTED_EXPORT_FORMATS.join(', ')}.`,
          },
        });
      }
      const doc = await documentService.getDocument({
        userId: req.user.id,
        documentId: req.params.documentId,
      });
      const exported = formatContentExport({
        title: doc.title,
        subtitle: doc.description || '',
        content: doc.extracted_text || '',
        format,
      });
      res.setHeader('Content-Type', exported.mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
      return res.send(exported.content);
    } catch (err) {
      return sendError(res, err);
    }
  });

  // ==========================================================================
  // Phase 12: Authenticated Owner Workspace Backup Export (JSON, zero secrets)
  // ==========================================================================
  router.get('/export/workspace', authMiddleware, async (req, res) => {
    try {
      const supabase = getClient();
      const userId = req.user.id;

      const safeSelect = async (table, columns) => {
        try {
          const { data, error } = await supabase
            .from(table)
            .select(columns)
            .eq('user_id', userId);
          if (error) return [];
          return data ?? [];
        } catch {
          return [];
        }
      };

      const [
        projects,
        conversations,
        messages,
        documents,
        chapters,
        memories,
        personalizationSettings,
        customInstructions,
        characters,
        relationships,
        events,
        locations,
        storyFacts,
      ] = await Promise.all([
        safeSelect('projects', 'id, name, description, instructions, instructions_enabled, archived_at, created_at, updated_at'),
        safeSelect('conversations', 'id, project_id, title, title_is_custom, archived_at, created_at, updated_at, last_message_at'),
        safeSelect('messages', 'id, conversation_id, role, content, model, status, created_at, updated_at'),
        // Intentionally omit internal storage_path from exported JSON
        safeSelect('documents', 'id, project_id, title, description, document_type, file_name, file_extension, source_type, extracted_text, word_count, created_at, updated_at'),
        safeSelect('chapters', 'id, project_id, title, chapter_number, content, sort_order, word_count, status, created_at, updated_at'),
        safeSelect('memories', 'id, project_id, scope_type, category, memory_type, content, confidence, evidence_type, status, importance, source_summary, created_at, updated_at'),
        safeSelect('user_personalization_settings', 'preferred_language, response_length, communication_style, response_tone, formatting_preference, explanation_detail, technical_language_preference, updated_at'),
        safeSelect('user_custom_instructions', 'instructions, is_enabled, updated_at'),
        safeSelect('story_characters', 'id, project_id, name, aliases, role, description, personality, background, appearance, status, created_at, updated_at'),
        safeSelect('story_character_relationships', 'id, project_id, character_a_id, character_b_id, relationship_type, description, status, source_reference, created_at, updated_at'),
        safeSelect('story_events', 'id, project_id, title, description, event_type, story_date, date_precision, chronological_order, location_id, status, created_at, updated_at'),
        safeSelect('story_locations', 'id, project_id, name, location_type, description, parent_location_id, created_at, updated_at'),
        safeSelect('story_facts', 'id, project_id, category, subject_type, fact, status, evidence_type, source_reference, created_at, updated_at'),
      ]);

      const exportPayload = {
        format: 'winx-workspace-backup-v1',
        exportedAt: new Date().toISOString(),
        data: {
          projects,
          conversations,
          messages,
          documents,
          chapters,
          memories,
          personalizationSettings: personalizationSettings[0] ?? null,
          globalCustomInstructions: customInstructions[0] ?? null,
          storyIntelligence: {
            characters,
            relationships,
            events,
            locations,
            facts: storyFacts,
          },
        },
      };

      const dateSlug = new Date().toISOString().slice(0, 10);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="winx-backup-${dateSlug}.json"`);
      return res.send(JSON.stringify(exportPayload, null, 2));
    } catch (err) {
      return sendError(res, err);
    }
  });

  return router;
}

export default createWritingRoutes();
