// Persistent chapter management service for long-form writing projects (Phase 6).
// Enforces owner-only project authorization and server-side word count calculation.
import { getSupabase } from '../../config/supabase.js';
import { isValidUuid } from '../conversations/conversationService.js';
import { DocumentError, countWords } from './fileValidation.js';

export const MAX_CHAPTER_TITLE_LENGTH = 200;
export const ALLOWED_CHAPTER_STATUSES = new Set(['draft', 'revised', 'final']);
export const DEFAULT_CHAPTER_LIMIT = 100;
export const MAX_CHAPTER_LIMIT = 500;

const CHAPTER_LIST_COLUMNS =
  'id, project_id, title, chapter_number, sort_order, word_count, status, indexing_status, indexing_error, indexed_at, created_at, updated_at, metadata';
const CHAPTER_DETAIL_COLUMNS = `${CHAPTER_LIST_COLUMNS}, content`;

function validateChapterTitle(rawTitle) {
  if (typeof rawTitle !== 'string') {
    throw new DocumentError('Chapter title must be a string.', {
      status: 400,
      code: 'INVALID_CHAPTER_TITLE',
    });
  }
  const cleaned = rawTitle.replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    throw new DocumentError('Chapter title cannot be empty.', {
      status: 400,
      code: 'EMPTY_CHAPTER_TITLE',
    });
  }
  if (cleaned.length > MAX_CHAPTER_TITLE_LENGTH) {
    throw new DocumentError(
      `Chapter title cannot exceed ${MAX_CHAPTER_TITLE_LENGTH} characters.`,
      { status: 400, code: 'CHAPTER_TITLE_TOO_LONG' },
    );
  }
  return cleaned;
}

function validateNonNegativeInt(value, fieldName) {
  if (!Number.isInteger(value) || value < 0) {
    throw new DocumentError(`${fieldName} must be a non-negative integer.`, {
      status: 400,
      code: 'INVALID_CHAPTER_NUMBER',
    });
  }
  return value;
}

function validateStatus(status) {
  if (!ALLOWED_CHAPTER_STATUSES.has(status)) {
    throw new DocumentError('Chapter status must be one of: draft, revised, final.', {
      status: 400,
      code: 'INVALID_CHAPTER_STATUS',
    });
  }
  return status;
}

function handleDbError(error, fallbackMessage) {
  if (!error) return;
  if (error.code === '42P01' || error.code === '42703') {
    throw new DocumentError(
      'Chapter tables are not initialized yet. Apply supabase/migrations/0005_documents_and_chapters.sql.',
      { status: 503, code: 'SCHEMA_NOT_READY' },
    );
  }
  throw new DocumentError(fallbackMessage, { status: 500, code: 'DATABASE_ERROR' });
}

export function createChapterService({ getClient = () => getSupabase() } = {}) {
  function requireClient() {
    try {
      return getClient();
    } catch {
      throw new DocumentError('Database service is not configured on the server.', {
        status: 503,
        code: 'DATABASE_NOT_CONFIGURED',
      });
    }
  }

  async function requireOwnedProject(supabase, userId, projectId) {
    if (!isValidUuid(projectId)) {
      throw new DocumentError('Invalid project identifier.', {
        status: 400,
        code: 'INVALID_PROJECT_ID',
      });
    }
    const { data, error } = await supabase
      .from('projects')
      .select('id')
      .eq('id', projectId.trim())
      .eq('user_id', userId)
      .maybeSingle();
    handleDbError(error, 'Unable to verify project ownership.');
    if (!data) {
      throw new DocumentError('Project not found.', {
        status: 404,
        code: 'PROJECT_NOT_FOUND',
      });
    }
    return data.id;
  }

  async function createChapter({
    userId,
    projectId,
    title,
    chapterNumber,
    content = '',
    status = 'draft',
    sortOrder,
  }) {
    const supabase = requireClient();
    const ownedProjectId = await requireOwnedProject(supabase, userId, projectId);
    const validTitle = validateChapterTitle(title);
    const validStatus = validateStatus(status);
    const exactContent = typeof content === 'string' ? content : '';

    // Determine next sort_order and chapter_number if omitted.
    let nextSort = sortOrder;
    let nextNumber = chapterNumber;
    if (nextSort === undefined || nextNumber === undefined) {
      const { data: existing, error: existingErr } = await supabase
        .from('chapters')
        .select('sort_order, chapter_number')
        .eq('project_id', ownedProjectId)
        .eq('user_id', userId)
        .order('sort_order', { ascending: false })
        .limit(1);
      handleDbError(existingErr, 'Unable to compute next chapter order.');
      const last = existing?.[0];
      if (nextSort === undefined) nextSort = last ? last.sort_order + 1 : 0;
      if (nextNumber === undefined) nextNumber = last ? last.chapter_number + 1 : 1;
    }

    const validSort = validateNonNegativeInt(nextSort, 'sortOrder');
    const validNumber = validateNonNegativeInt(nextNumber, 'chapterNumber');

    const { data, error } = await supabase
      .from('chapters')
      .insert({
        user_id: userId,
        project_id: ownedProjectId,
        title: validTitle,
        chapter_number: validNumber,
        content: exactContent,
        sort_order: validSort,
        word_count: countWords(exactContent),
        status: validStatus,
      })
      .select(CHAPTER_DETAIL_COLUMNS)
      .single();

    handleDbError(error, 'Unable to create chapter.');
    return data;
  }

  async function listChapters({ userId, projectId, query = '', limit: rawLimit, offset: rawOffset }) {
    const supabase = requireClient();
    const ownedProjectId = await requireOwnedProject(supabase, userId, projectId);

    const limit =
      rawLimit === undefined || rawLimit === ''
        ? DEFAULT_CHAPTER_LIMIT
        : Number.parseInt(String(rawLimit), 10);
    const offset =
      rawOffset === undefined || rawOffset === '' ? 0 : Number.parseInt(String(rawOffset), 10);

    if (Number.isNaN(limit) || limit < 1 || limit > MAX_CHAPTER_LIMIT || Number.isNaN(offset) || offset < 0) {
      throw new DocumentError('Invalid pagination parameters.', {
        status: 400,
        code: 'INVALID_PAGINATION',
      });
    }

    let dbQuery = supabase
      .from('chapters')
      .select(CHAPTER_LIST_COLUMNS, { count: 'exact' })
      .eq('project_id', ownedProjectId)
      .eq('user_id', userId)
      .order('sort_order', { ascending: true })
      .order('chapter_number', { ascending: true })
      .order('created_at', { ascending: true })
      .range(offset, offset + limit - 1);

    const cleanedSearch = typeof query === 'string' ? query.trim() : '';
    if (cleanedSearch) {
      const escaped = cleanedSearch.slice(0, 120).replace(/[%_\\]/g, (ch) => `\\${ch}`);
      dbQuery = dbQuery.ilike('title', `%${escaped}%`);
    }

    const { data, error, count } = await dbQuery;
    handleDbError(error, 'Unable to list project chapters.');

    return {
      chapters: data ?? [],
      pagination: {
        limit,
        offset,
        total: typeof count === 'number' ? count : (data?.length ?? 0),
        hasMore: typeof count === 'number' ? offset + (data?.length ?? 0) < count : false,
      },
    };
  }

  async function getChapter({ userId, chapterId }) {
    const supabase = requireClient();
    if (!isValidUuid(chapterId)) {
      throw new DocumentError('Invalid chapter identifier.', {
        status: 400,
        code: 'INVALID_CHAPTER_ID',
      });
    }

    const { data, error } = await supabase
      .from('chapters')
      .select(CHAPTER_DETAIL_COLUMNS)
      .eq('id', chapterId.trim())
      .eq('user_id', userId)
      .maybeSingle();

    handleDbError(error, 'Unable to load chapter.');
    if (!data) {
      throw new DocumentError('Chapter not found.', {
        status: 404,
        code: 'CHAPTER_NOT_FOUND',
      });
    }
    return data;
  }

  async function updateChapter({ userId, chapterId, title, chapterNumber, content, status, sortOrder }) {
    const supabase = requireClient();
    const existing = await getChapter({ userId, chapterId });
    const updates = {};

    if (title !== undefined) updates.title = validateChapterTitle(title);
    if (chapterNumber !== undefined) {
      updates.chapter_number = validateNonNegativeInt(chapterNumber, 'chapterNumber');
    }
    if (sortOrder !== undefined) {
      updates.sort_order = validateNonNegativeInt(sortOrder, 'sortOrder');
    }
    if (status !== undefined) updates.status = validateStatus(status);
    if (content !== undefined) {
      if (typeof content !== 'string') {
        throw new DocumentError('Chapter content must be a string.', {
          status: 400,
          code: 'INVALID_CHAPTER_CONTENT',
        });
      }
      // Preserve exact content (paragraphs, line breaks, Markdown) and calculate word count server-side.
      updates.content = content;
      updates.word_count = countWords(content);
    }

    if (Object.keys(updates).length === 0) {
      throw new DocumentError('At least one updatable chapter field is required.', {
        status: 400,
        code: 'EMPTY_UPDATE',
      });
    }

    const { data, error } = await supabase
      .from('chapters')
      .update(updates)
      .eq('id', existing.id)
      .eq('user_id', userId)
      .select(CHAPTER_DETAIL_COLUMNS)
      .single();

    handleDbError(error, 'Unable to update chapter.');
    return data;
  }

  async function reorderChapters({ userId, projectId, chapterIds }) {
    const supabase = requireClient();
    const ownedProjectId = await requireOwnedProject(supabase, userId, projectId);

    if (!Array.isArray(chapterIds) || chapterIds.length === 0) {
      throw new DocumentError('chapterIds must be a non-empty array of chapter IDs.', {
        status: 400,
        code: 'INVALID_REORDER_PAYLOAD',
      });
    }

    const uniqueIds = new Set(chapterIds);
    if (uniqueIds.size !== chapterIds.length) {
      throw new DocumentError('chapterIds must not contain duplicates.', {
        status: 400,
        code: 'DUPLICATE_CHAPTER_IDS',
      });
    }

    const { data: currentRows, error: fetchErr } = await supabase
      .from('chapters')
      .select('id, sort_order')
      .eq('project_id', ownedProjectId)
      .eq('user_id', userId);
    handleDbError(fetchErr, 'Unable to load project chapters for reordering.');

    const currentById = new Map((currentRows ?? []).map((r) => [r.id, r]));
    for (const id of chapterIds) {
      if (!currentById.has(id)) {
        throw new DocumentError(`Chapter "${id}" does not belong to this project.`, {
          status: 404,
          code: 'CHAPTER_NOT_FOUND',
        });
      }
    }

    // Update only chapters whose sort_order actually changed.
    let updatedCount = 0;
    for (let idx = 0; idx < chapterIds.length; idx += 1) {
      const id = chapterIds[idx];
      if (currentById.get(id).sort_order !== idx) {
        const { error: updErr } = await supabase
          .from('chapters')
          .update({ sort_order: idx })
          .eq('id', id)
          .eq('project_id', ownedProjectId)
          .eq('user_id', userId);
        handleDbError(updErr, 'Unable to update chapter order.');
        updatedCount += 1;
      }
    }

    const { chapters } = await listChapters({ userId, projectId: ownedProjectId });
    return { chapters, updatedCount };
  }

  async function deleteChapter({ userId, chapterId }) {
    const supabase = requireClient();
    const existing = await getChapter({ userId, chapterId });

    const { error } = await supabase
      .from('chapters')
      .delete()
      .eq('id', existing.id)
      .eq('user_id', userId);

    handleDbError(error, 'Unable to delete chapter.');
    return { deleted: true, id: existing.id };
  }

  return {
    createChapter,
    listChapters,
    getChapter,
    updateChapter,
    reorderChapters,
    deleteChapter,
  };
}

export const defaultChapterService = createChapterService();
