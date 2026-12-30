// Document and chapter knowledge indexing pipeline (Phase 7).
// Handles content hashing, change detection, chunking, embedding generation,
// transactional-style chunk replacement, duplicate-run locking, and status tracking.
import { getSupabase } from '../../config/supabase.js';
import { isValidUuid } from '../conversations/conversationService.js';
import { chunkText, computeContentHash } from './chunkingService.js';
import { defaultEmbeddingService } from './embeddingService.js';

export class KnowledgeError extends Error {
  constructor(message, { status = 500, code = 'KNOWLEDGE_ERROR' } = {}) {
    super(message);
    this.name = 'KnowledgeError';
    this.status = status;
    this.code = code;
  }
}

export function formatPgVector(values) {
  return `[${values.join(',')}]`;
}

function handleDbError(error, fallbackMessage) {
  if (!error) return;
  if (error.code === '42P01' || error.code === '42703' || error.code === '42883') {
    throw new KnowledgeError(
      'Knowledge base tables or pgvector RPCs are not initialized yet. Apply supabase/migrations/0006_knowledge_and_rag.sql.',
      { status: 503, code: 'SCHEMA_NOT_READY' },
    );
  }
  throw new KnowledgeError(fallbackMessage, { status: 500, code: 'DATABASE_ERROR' });
}

export function createIndexingService({
  getClient = () => getSupabase(),
  embeddingService = defaultEmbeddingService,
} = {}) {
  const activeLocks = new Set();

  function requireClient() {
    try {
      return getClient();
    } catch {
      throw new KnowledgeError('Database service is not configured on the server.', {
        status: 503,
        code: 'DATABASE_NOT_CONFIGURED',
      });
    }
  }

  function requireUuid(id, label = 'source') {
    if (!isValidUuid(id)) {
      throw new KnowledgeError(`Invalid ${label} identifier.`, {
        status: 400,
        code: 'INVALID_IDENTIFIER',
      });
    }
    return id.trim();
  }

  async function loadSource({ supabase, userId, sourceType, sourceId }) {
    const id = requireUuid(sourceId, sourceType);

    if (sourceType === 'document') {
      const { data, error } = await supabase
        .from('documents')
        .select(
          'id, user_id, project_id, title, document_type, extracted_text, processing_status, indexing_status, indexing_error, content_hash, source_version, indexed_at',
        )
        .eq('id', id)
        .eq('user_id', userId)
        .maybeSingle();
      handleDbError(error, 'Unable to load document for indexing.');
      if (!data) {
        throw new KnowledgeError('Document not found.', {
          status: 404,
          code: 'SOURCE_NOT_FOUND',
        });
      }
      return {
        table: 'documents',
        id: data.id,
        projectId: data.project_id ?? null,
        title: data.title,
        text: data.extracted_text ?? '',
        indexingStatus: data.indexing_status ?? 'pending',
        indexingError: data.indexing_error ?? null,
        contentHash: data.content_hash ?? null,
        sourceVersion: data.source_version ?? 1,
        indexedAt: data.indexed_at ?? null,
        sourceMeta: {
          sourceType: 'document',
          documentId: data.id,
          title: data.title,
          documentType: data.document_type ?? 'Document',
        },
      };
    }

    if (sourceType === 'chapter') {
      const { data, error } = await supabase
        .from('chapters')
        .select(
          'id, user_id, project_id, title, chapter_number, content, indexing_status, indexing_error, content_hash, source_version, indexed_at',
        )
        .eq('id', id)
        .eq('user_id', userId)
        .maybeSingle();
      handleDbError(error, 'Unable to load chapter for indexing.');
      if (!data) {
        throw new KnowledgeError('Chapter not found.', {
          status: 404,
          code: 'SOURCE_NOT_FOUND',
        });
      }
      return {
        table: 'chapters',
        id: data.id,
        projectId: data.project_id,
        title: data.title,
        text: data.content ?? '',
        indexingStatus: data.indexing_status ?? 'pending',
        indexingError: data.indexing_error ?? null,
        contentHash: data.content_hash ?? null,
        sourceVersion: data.source_version ?? 1,
        indexedAt: data.indexed_at ?? null,
        sourceMeta: {
          sourceType: 'chapter',
          chapterId: data.id,
          title: data.title,
          chapterNumber: data.chapter_number,
        },
      };
    }

    throw new KnowledgeError('sourceType must be "document" or "chapter".', {
      status: 400,
      code: 'INVALID_SOURCE_TYPE',
    });
  }

  async function indexSource({ userId, sourceType, sourceId, force = false }) {
    const supabase = requireClient();
    const lockKey = `${sourceType}:${sourceId}`;

    if (activeLocks.has(lockKey)) {
      throw new KnowledgeError('This source is already being indexed.', {
        status: 409,
        code: 'ALREADY_INDEXING',
      });
    }

    activeLocks.add(lockKey);

    try {
      const source = await loadSource({ supabase, userId, sourceType, sourceId });
      const text = (source.text ?? '').trim();

      if (!text) {
        await supabase
          .from(source.table)
          .update({
            indexing_status: 'not_required',
            indexing_error: null,
            content_hash: null,
          })
          .eq('id', source.id)
          .eq('user_id', userId);

        // Remove any stale chunks if content was cleared.
        const col = sourceType === 'document' ? 'document_id' : 'chapter_id';
        await supabase.from('knowledge_chunks').delete().eq(col, source.id).eq('user_id', userId);

        return {
          sourceId: source.id,
          sourceType,
          indexingStatus: 'not_required',
          chunkCount: 0,
          skipped: true,
          reason: 'empty_content',
        };
      }

      const nextHash = computeContentHash(text);
      const embedStatus = embeddingService.getStatus();

      // Skip re-indexing if content hash is unchanged and existing chunks match active model/dims.
      if (!force && source.contentHash === nextHash && source.indexingStatus === 'completed' && embedStatus.configured) {
        const col = sourceType === 'document' ? 'document_id' : 'chapter_id';
        const { data: sampleChunks } = await supabase
          .from('knowledge_chunks')
          .select('id, embedding_model, embedding_dimensions')
          .eq(col, source.id)
          .eq('user_id', userId)
          .limit(1);

        const existingChunk = sampleChunks?.[0];
        if (
          existingChunk &&
          existingChunk.embedding_model === embedStatus.model &&
          existingChunk.embedding_dimensions === embedStatus.dimensions
        ) {
          return {
            sourceId: source.id,
            sourceType,
            indexingStatus: 'completed',
            skipped: true,
            reason: 'unchanged',
          };
        }
      }

      // Mark source as processing.
      await supabase
        .from(source.table)
        .update({ indexing_status: 'processing', indexing_error: null })
        .eq('id', source.id)
        .eq('user_id', userId);

      const nextVersion = (source.sourceVersion || 1) + (source.contentHash ? 1 : 0);
      const chunks = chunkText({
        text,
        sourceMetadata: {
          ...source.sourceMeta,
          projectId: source.projectId,
          sourceVersion: nextVersion,
        },
      });

      const embedded = await embeddingService.embedTexts(chunks.map((c) => c.content));
      const col = sourceType === 'document' ? 'document_id' : 'chapter_id';

      // Replace old chunks with the new version's chunks.
      const { error: delError } = await supabase
        .from('knowledge_chunks')
        .delete()
        .eq(col, source.id)
        .eq('user_id', userId);
      handleDbError(delError, 'Unable to clear previous knowledge chunks.');

      const rowsToInsert = chunks.map((chunk, i) => ({
        user_id: userId,
        project_id: source.projectId,
        document_id: sourceType === 'document' ? source.id : null,
        chapter_id: sourceType === 'chapter' ? source.id : null,
        source_type: sourceType,
        chunk_index: chunk.chunkIndex,
        content: chunk.content,
        token_count: chunk.tokenCount,
        embedding: formatPgVector(embedded.vectors[i]),
        embedding_provider: embedded.provider,
        embedding_model: embedded.model,
        embedding_dimensions: embedded.dimensions,
        content_hash: nextHash,
        source_version: nextVersion,
        metadata: chunk.metadata,
      }));

      const { error: insertError } = await supabase
        .from('knowledge_chunks')
        .insert(rowsToInsert);
      handleDbError(insertError, 'Unable to store indexed knowledge chunks.');

      const now = new Date().toISOString();
      const { error: updError } = await supabase
        .from(source.table)
        .update({
          indexing_status: 'completed',
          indexing_error: null,
          content_hash: nextHash,
          source_version: nextVersion,
          indexed_at: now,
        })
        .eq('id', source.id)
        .eq('user_id', userId);
      handleDbError(updError, 'Unable to finalize indexing status.');

      return {
        sourceId: source.id,
        sourceType,
        indexingStatus: 'completed',
        chunkCount: rowsToInsert.length,
        embeddingModel: embedded.model,
        embeddingDimensions: embedded.dimensions,
        sourceVersion: nextVersion,
        skipped: false,
      };
    } catch (err) {
      // Record failure safely on the source without leaking sensitive internals.
      const safeMessage =
        err instanceof KnowledgeError || err?.name === 'AiServiceError'
          ? err.message
          : 'Indexing failed unexpectedly. Please retry.';
      const table = sourceType === 'document' ? 'documents' : sourceType === 'chapter' ? 'chapters' : null;
      if (table && isValidUuid(sourceId)) {
        await supabase
          .from(table)
          .update({ indexing_status: 'failed', indexing_error: safeMessage })
          .eq('id', sourceId.trim())
          .eq('user_id', userId)
          .catch(() => {});
      }
      throw err;
    } finally {
      activeLocks.delete(lockKey);
    }
  }

  async function indexDocument({ userId, documentId, force = false }) {
    return indexSource({ userId, sourceType: 'document', sourceId: documentId, force });
  }

  async function indexChapter({ userId, chapterId, force = false }) {
    return indexSource({ userId, sourceType: 'chapter', sourceId: chapterId, force });
  }

  async function resolveSourceTypeById({ supabase, userId, sourceId }) {
    const id = requireUuid(sourceId, 'source');
    const { data: doc } = await supabase
      .from('documents')
      .select('id')
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle();
    if (doc) return 'document';

    const { data: ch } = await supabase
      .from('chapters')
      .select('id')
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle();
    if (ch) return 'chapter';

    throw new KnowledgeError('Knowledge source not found.', {
      status: 404,
      code: 'SOURCE_NOT_FOUND',
    });
  }

  async function reindexSource({ userId, sourceId, sourceType = null }) {
    const supabase = requireClient();
    const resolvedType =
      sourceType || (await resolveSourceTypeById({ supabase, userId, sourceId }));
    return indexSource({ userId, sourceType: resolvedType, sourceId, force: true });
  }

  async function getSourceStatus({ userId, sourceId, sourceType = null }) {
    const supabase = requireClient();
    const resolvedType =
      sourceType || (await resolveSourceTypeById({ supabase, userId, sourceId }));
    const source = await loadSource({ supabase, userId, sourceType: resolvedType, sourceId });

    const col = resolvedType === 'document' ? 'document_id' : 'chapter_id';
    const { count } = await supabase
      .from('knowledge_chunks')
      .select('id', { count: 'exact', head: true })
      .eq(col, source.id)
      .eq('user_id', userId);

    return {
      sourceId: source.id,
      sourceType: resolvedType,
      title: source.title,
      projectId: source.projectId,
      indexingStatus: source.indexingStatus,
      indexingError: source.indexingError,
      sourceVersion: source.sourceVersion,
      indexedAt: source.indexedAt,
      chunkCount: count ?? 0,
    };
  }

  // Deletes ONLY indexed chunks; preserves the original document or chapter untouched.
  async function deleteSourceIndex({ userId, sourceId, sourceType = null }) {
    const supabase = requireClient();
    const resolvedType =
      sourceType || (await resolveSourceTypeById({ supabase, userId, sourceId }));
    const id = requireUuid(sourceId, resolvedType);
    const col = resolvedType === 'document' ? 'document_id' : 'chapter_id';
    const table = resolvedType === 'document' ? 'documents' : 'chapters';

    const { error: delErr } = await supabase
      .from('knowledge_chunks')
      .delete()
      .eq(col, id)
      .eq('user_id', userId);
    handleDbError(delErr, 'Unable to delete indexed knowledge chunks.');

    const { error: updErr } = await supabase
      .from(table)
      .update({
        indexing_status: 'pending',
        indexing_error: null,
        content_hash: null,
        indexed_at: null,
      })
      .eq('id', id)
      .eq('user_id', userId);
    handleDbError(updErr, 'Unable to reset source indexing status.');

    return { deleted: true, sourceId: id, sourceType: resolvedType };
  }

  async function getKnowledgeStats({ userId, projectId = null }) {
    const supabase = requireClient();

    let chunkQuery = supabase
      .from('knowledge_chunks')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId);

    if (projectId) {
      chunkQuery = chunkQuery.eq('project_id', requireUuid(projectId, 'project'));
    }

    const { count: chunkCount, error: chunkErr } = await chunkQuery;
    handleDbError(chunkErr, 'Unable to load knowledge statistics.');

    const embedStatus = embeddingService.getStatus();
    return {
      totalChunks: chunkCount ?? 0,
      embedding: {
        configured: embedStatus.configured,
        provider: embedStatus.provider,
        model: embedStatus.model,
        dimensions: embedStatus.dimensions,
        reason: embedStatus.reason,
      },
    };
  }

  return {
    indexDocument,
    indexChapter,
    reindexSource,
    getSourceStatus,
    deleteSourceIndex,
    getKnowledgeStats,
  };
}

export const defaultIndexingService = createIndexingService();
