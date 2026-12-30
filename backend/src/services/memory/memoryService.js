// Core Phase 8 Persistent Memory CRUD, review workflow, sources, and history service.
// Every operation independently verifies user_id ownership (mandatory because the
// backend service-role client bypasses PostgreSQL RLS).
import { getSupabase } from '../../config/supabase.js';
import {
  EVIDENCE_TYPES,
  MAX_SOURCE_EXCERPT_LENGTH,
  MAX_SOURCE_SUMMARY_LENGTH,
  MEMORY_SOURCE_TYPES,
  MEMORY_STATUSES,
  MEMORY_TYPES,
  MemoryError,
  clampConfidence,
  clampImportance,
  isValidUuid,
  normalizeMemoryCategory,
  validateMemoryContent,
  validateScopeAndProject,
} from './memoryConstants.js';
import { analyzeCandidateAgainstExisting } from './dedupAndConflictService.js';

export function createMemoryService({ supabaseClient = null } = {}) {
  function db() {
    return supabaseClient ?? getSupabase();
  }

  async function verifyProjectOwnership({ userId, projectId }) {
    if (!projectId) return null;
    const { data, error } = await db()
      .from('projects')
      .select('id, user_id, name')
      .eq('id', projectId)
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      throw new MemoryError('Unable to verify project ownership.', {
        status: 500,
        code: 'DB_ERROR',
      });
    }
    if (!data) {
      throw new MemoryError('Project not found.', {
        status: 404,
        code: 'PROJECT_NOT_FOUND',
      });
    }
    return data;
  }

  async function recordHistory({
    memoryId,
    userId,
    action,
    previousContent = null,
    newContent = null,
    previousStatus = null,
    newStatus = null,
    metadata = {},
  }) {
    const { error } = await db().from('memory_history').insert({
      memory_id: memoryId,
      user_id: userId,
      action,
      previous_content: previousContent,
      new_content: newContent,
      previous_status: previousStatus,
      new_status: newStatus,
      metadata: metadata && typeof metadata === 'object' ? metadata : {},
    });
    if (error) {
      throw new MemoryError('Unable to record memory history.', {
        status: 500,
        code: 'DB_ERROR',
      });
    }
  }

  async function addMemorySource({
    memoryId,
    userId,
    conversationId = null,
    messageId = null,
    documentId = null,
    chapterId = null,
    sourceType = 'manual',
    sourceExcerpt = '',
    sourceTimestamp = null,
    metadata = {},
  }) {
    const safeType = MEMORY_SOURCE_TYPES.includes(sourceType) ? sourceType : 'manual';
    const safeExcerpt =
      typeof sourceExcerpt === 'string'
        ? sourceExcerpt.trim().slice(0, MAX_SOURCE_EXCERPT_LENGTH)
        : '';

    const { data, error } = await db()
      .from('memory_sources')
      .insert({
        memory_id: memoryId,
        user_id: userId,
        conversation_id: isValidUuid(conversationId) ? conversationId : null,
        message_id: isValidUuid(messageId) ? messageId : null,
        document_id: isValidUuid(documentId) ? documentId : null,
        chapter_id: isValidUuid(chapterId) ? chapterId : null,
        source_type: safeType,
        source_excerpt: safeExcerpt,
        source_timestamp: sourceTimestamp || new Date().toISOString(),
        metadata: metadata && typeof metadata === 'object' ? metadata : {},
      })
      .select()
      .single();

    if (error) {
      throw new MemoryError('Unable to save memory source reference.', {
        status: 500,
        code: 'DB_ERROR',
      });
    }
    return data;
  }

  async function listExistingScopeMemories({ userId, scopeType, projectId }) {
    let query = db()
      .from('memories')
      .select('id, user_id, project_id, scope_type, status, content, category')
      .eq('user_id', userId)
      .eq('scope_type', scopeType)
      .in('status', ['approved', 'candidate']);

    if (scopeType === 'project' && projectId) {
      query = query.eq('project_id', projectId);
    } else {
      query = query.is('project_id', null);
    }

    const { data, error } = await query;
    if (error) return [];
    return data ?? [];
  }

  async function createMemory({
    userId,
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
    checkConflicts = true,
  }) {
    const cleanContent = validateMemoryContent(content);
    const scope = validateScopeAndProject({ scopeType, projectId });

    if (scope.scopeType === 'project') {
      await verifyProjectOwnership({ userId, projectId: scope.projectId });
    }

    const safeCategory = normalizeMemoryCategory(category);
    const safeType = MEMORY_TYPES.includes(memoryType) ? memoryType : 'fact';
    const safeEvidence = EVIDENCE_TYPES.includes(evidenceType) ? evidenceType : 'user_stated';
    const safeStatus = ['candidate', 'approved'].includes(status) ? status : 'candidate';
    const safeConfidence = clampConfidence(confidence, safeStatus === 'approved' ? 1.0 : 0.8);
    const safeImportance = clampImportance(importance, 3);
    const safeSummary =
      typeof sourceSummary === 'string'
        ? sourceSummary.trim().slice(0, MAX_SOURCE_SUMMARY_LENGTH)
        : '';

    const nextMetadata = { ...(metadata && typeof metadata === 'object' ? metadata : {}) };

    let analysis = {
      isDuplicate: false,
      duplicateMatch: null,
      hasConflict: false,
      conflictMatch: null,
    };

    if (checkConflicts) {
      const existing = await listExistingScopeMemories({
        userId,
        scopeType: scope.scopeType,
        projectId: scope.projectId,
      });
      analysis = analyzeCandidateAgainstExisting(
        { content: cleanContent, scopeType: scope.scopeType, projectId: scope.projectId },
        existing,
      );
      if (analysis.isDuplicate && analysis.duplicateMatch) {
        nextMetadata.duplicateWarning = analysis.duplicateMatch;
      }
      if (analysis.hasConflict && analysis.conflictMatch) {
        nextMetadata.conflictWarning = analysis.conflictMatch;
      }
    }

    const nowIso = new Date().toISOString();
    const { data, error } = await db()
      .from('memories')
      .insert({
        user_id: userId,
        project_id: scope.projectId,
        scope_type: scope.scopeType,
        category: safeCategory,
        memory_type: safeType,
        content: cleanContent,
        confidence: safeConfidence,
        evidence_type: safeEvidence,
        status: safeStatus,
        importance: safeImportance,
        source_summary: safeSummary,
        approved_at: safeStatus === 'approved' ? nowIso : null,
        metadata: nextMetadata,
      })
      .select()
      .single();

    if (error || !data) {
      throw new MemoryError('Unable to create memory.', { status: 500, code: 'DB_ERROR' });
    }

    await addMemorySource({
      memoryId: data.id,
      userId,
      conversationId: source?.conversationId ?? null,
      messageId: source?.messageId ?? null,
      documentId: source?.documentId ?? null,
      chapterId: source?.chapterId ?? null,
      sourceType: source?.sourceType ?? 'manual',
      sourceExcerpt: source?.sourceExcerpt ?? '',
      sourceTimestamp: source?.sourceTimestamp ?? nowIso,
      metadata: source?.metadata ?? {},
    });

    await recordHistory({
      memoryId: data.id,
      userId,
      action: 'created',
      previousContent: null,
      newContent: data.content,
      previousStatus: null,
      newStatus: data.status,
      metadata: {
        evidenceType: data.evidence_type,
        hasConflict: analysis.hasConflict,
        isDuplicate: analysis.isDuplicate,
      },
    });

    return { memory: data, analysis };
  }

  async function listMemories({
    userId,
    status = null,
    scopeType = null,
    projectId = null,
    category = null,
    q = '',
    limit = 100,
    offset = 0,
  }) {
    const safeLimit = Math.max(1, Math.min(Number.parseInt(limit, 10) || 100, 200));
    const safeOffset = Math.max(0, Number.parseInt(offset, 10) || 0);

    let query = db()
      .from('memories')
      .select('*')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .range(safeOffset, safeOffset + safeLimit - 1);

    if (status && MEMORY_STATUSES.includes(status)) {
      query = query.eq('status', status);
    }
    if (scopeType && ['global', 'project'].includes(scopeType)) {
      query = query.eq('scope_type', scopeType);
    }
    if (projectId) {
      if (!isValidUuid(projectId)) {
        throw new MemoryError('Invalid project identifier.', {
          status: 400,
          code: 'INVALID_PROJECT_ID',
        });
      }
      query = query.eq('project_id', projectId);
    }
    if (category && category !== 'all') {
      query = query.eq('category', normalizeMemoryCategory(category, category));
    }

    const { data, error } = await query;
    if (error) {
      throw new MemoryError('Unable to list memories.', { status: 500, code: 'DB_ERROR' });
    }

    let rows = data ?? [];
    const trimmedQ = typeof q === 'string' ? q.trim().toLowerCase() : '';
    if (trimmedQ) {
      rows = rows.filter(
        (m) =>
          (m.content || '').toLowerCase().includes(trimmedQ) ||
          (m.category || '').toLowerCase().includes(trimmedQ) ||
          (m.source_summary || '').toLowerCase().includes(trimmedQ),
      );
    }

    return {
      memories: rows,
      pagination: { limit: safeLimit, offset: safeOffset, count: rows.length },
    };
  }

  async function listCandidates({ userId, projectId = null, limit = 100, offset = 0 }) {
    return listMemories({
      userId,
      status: 'candidate',
      projectId,
      limit,
      offset,
    });
  }

  async function getMemory({ userId, memoryId }) {
    if (!isValidUuid(memoryId)) {
      throw new MemoryError('Invalid memory identifier.', {
        status: 400,
        code: 'INVALID_MEMORY_ID',
      });
    }

    const { data, error } = await db()
      .from('memories')
      .select('*')
      .eq('id', memoryId)
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      throw new MemoryError('Unable to load memory.', { status: 500, code: 'DB_ERROR' });
    }
    if (!data) {
      throw new MemoryError('Memory not found.', { status: 404, code: 'MEMORY_NOT_FOUND' });
    }
    return data;
  }

  async function updateMemory({ userId, memoryId, updates = {} }) {
    const existing = await getMemory({ userId, memoryId });
    const patch = {};

    if (updates.content !== undefined) {
      patch.content = validateMemoryContent(updates.content);
    }
    if (updates.category !== undefined) {
      patch.category = normalizeMemoryCategory(updates.category, existing.category);
    }
    if (updates.memoryType !== undefined && MEMORY_TYPES.includes(updates.memoryType)) {
      patch.memory_type = updates.memoryType;
    }
    if (updates.importance !== undefined) {
      patch.importance = clampImportance(updates.importance, existing.importance);
    }
    if (updates.scopeType !== undefined || updates.projectId !== undefined) {
      const nextScope = validateScopeAndProject({
        scopeType: updates.scopeType ?? existing.scope_type,
        projectId:
          updates.projectId !== undefined ? updates.projectId : existing.project_id,
      });
      if (nextScope.scopeType === 'project') {
        await verifyProjectOwnership({ userId, projectId: nextScope.projectId });
      }
      patch.scope_type = nextScope.scopeType;
      patch.project_id = nextScope.projectId;
    }

    if (Object.keys(patch).length === 0) {
      return existing;
    }

    patch.updated_at = new Date().toISOString();

    const { data, error } = await db()
      .from('memories')
      .update(patch)
      .eq('id', memoryId)
      .eq('user_id', userId)
      .select()
      .single();

    if (error || !data) {
      throw new MemoryError('Unable to update memory.', { status: 500, code: 'DB_ERROR' });
    }

    await recordHistory({
      memoryId: data.id,
      userId,
      action: 'edited',
      previousContent: existing.content,
      newContent: data.content,
      previousStatus: existing.status,
      newStatus: data.status,
      metadata: { fields: Object.keys(patch).filter((k) => k !== 'updated_at') },
    });

    return data;
  }

  async function approveMemory({
    userId,
    memoryId,
    content = undefined,
    category = undefined,
    importance = undefined,
    supersedeMemoryId = null,
  }) {
    const existing = await getMemory({ userId, memoryId });

    if (existing.status === 'approved') {
      return { memory: existing, supersededMemory: null };
    }

    const nextContent =
      content !== undefined ? validateMemoryContent(content) : existing.content;
    const nextCategory =
      category !== undefined ? normalizeMemoryCategory(category, existing.category) : existing.category;
    const nextImportance =
      importance !== undefined ? clampImportance(importance, existing.importance) : existing.importance;

    // Clear stale duplicate/conflict banners once owner explicitly reviews & approves
    const cleanedMetadata = { ...(existing.metadata || {}) };
    delete cleanedMetadata.conflictWarning;
    delete cleanedMetadata.duplicateWarning;

    const nowIso = new Date().toISOString();
    const { data: approved, error } = await db()
      .from('memories')
      .update({
        content: nextContent,
        category: nextCategory,
        importance: nextImportance,
        evidence_type:
          existing.evidence_type === 'ai_inference' ? 'user_confirmed' : existing.evidence_type,
        status: 'approved',
        approved_at: nowIso,
        rejected_at: null,
        metadata: cleanedMetadata,
        updated_at: nowIso,
      })
      .eq('id', memoryId)
      .eq('user_id', userId)
      .select()
      .single();

    if (error || !approved) {
      throw new MemoryError('Unable to approve memory.', { status: 500, code: 'DB_ERROR' });
    }

    await recordHistory({
      memoryId: approved.id,
      userId,
      action: 'approved',
      previousContent: existing.content,
      newContent: approved.content,
      previousStatus: existing.status,
      newStatus: 'approved',
      metadata: supersedeMemoryId ? { supersededMemoryId: supersedeMemoryId } : {},
    });

    let supersededMemory = null;
    if (supersedeMemoryId && isValidUuid(supersedeMemoryId) && supersedeMemoryId !== memoryId) {
      const target = await getMemory({ userId, memoryId: supersedeMemoryId });
      const { data: supData, error: supErr } = await db()
        .from('memories')
        .update({
          status: 'superseded',
          superseded_by: approved.id,
          updated_at: nowIso,
        })
        .eq('id', target.id)
        .eq('user_id', userId)
        .select()
        .single();

      if (!supErr && supData) {
        supersededMemory = supData;
        await recordHistory({
          memoryId: target.id,
          userId,
          action: 'superseded',
          previousContent: target.content,
          newContent: approved.content,
          previousStatus: target.status,
          newStatus: 'superseded',
          metadata: { supersededBy: approved.id },
        });
      }
    }

    return { memory: approved, supersededMemory };
  }

  async function rejectMemory({ userId, memoryId, reason = '' }) {
    const existing = await getMemory({ userId, memoryId });
    const nowIso = new Date().toISOString();

    const { data: rejected, error } = await db()
      .from('memories')
      .update({
        status: 'rejected',
        rejected_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', memoryId)
      .eq('user_id', userId)
      .select()
      .single();

    if (error || !rejected) {
      throw new MemoryError('Unable to reject memory.', { status: 500, code: 'DB_ERROR' });
    }

    await recordHistory({
      memoryId: rejected.id,
      userId,
      action: 'rejected',
      previousContent: existing.content,
      newContent: rejected.content,
      previousStatus: existing.status,
      newStatus: 'rejected',
      metadata: reason ? { reason: String(reason).slice(0, 300) } : {},
    });

    return rejected;
  }

  // Permanent deletion: ON DELETE CASCADE purges memory_sources and memory_history
  // so permanently deleted information does NOT remain in retrieval or history records.
  async function deleteMemory({ userId, memoryId }) {
    await getMemory({ userId, memoryId });

    const { error } = await db()
      .from('memories')
      .delete()
      .eq('id', memoryId)
      .eq('user_id', userId);

    if (error) {
      throw new MemoryError('Unable to delete memory.', { status: 500, code: 'DB_ERROR' });
    }
    return { deleted: true, id: memoryId };
  }

  async function getMemorySources({ userId, memoryId }) {
    await getMemory({ userId, memoryId });

    const { data, error } = await db()
      .from('memory_sources')
      .select('*')
      .eq('memory_id', memoryId)
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) {
      throw new MemoryError('Unable to load memory sources.', { status: 500, code: 'DB_ERROR' });
    }
    return data ?? [];
  }

  async function getMemoryHistory({ userId, memoryId }) {
    await getMemory({ userId, memoryId });

    const { data, error } = await db()
      .from('memory_history')
      .select('*')
      .eq('memory_id', memoryId)
      .eq('user_id', userId)
      .order('changed_at', { ascending: false });

    if (error) {
      throw new MemoryError('Unable to load memory history.', { status: 500, code: 'DB_ERROR' });
    }
    return data ?? [];
  }

  async function searchMemories({
    userId,
    query = '',
    scopeType = null,
    projectId = null,
    status = null,
    category = null,
    limit = 50,
  }) {
    const trimmed = typeof query === 'string' ? query.trim() : '';
    if (!trimmed) {
      throw new MemoryError('Search query is required.', {
        status: 400,
        code: 'INVALID_QUERY',
      });
    }
    return listMemories({
      userId,
      status,
      scopeType,
      projectId,
      category,
      q: trimmed,
      limit,
      offset: 0,
    });
  }

  return {
    createMemory,
    listMemories,
    listCandidates,
    getMemory,
    updateMemory,
    approveMemory,
    rejectMemory,
    deleteMemory,
    getMemorySources,
    getMemoryHistory,
    searchMemories,
    listExistingScopeMemories,
    verifyProjectOwnership,
  };
}

export const defaultMemoryService = createMemoryService();
