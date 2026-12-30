// Persistent document management service (Supabase PostgreSQL + private Storage).
// Enforces owner-only access using verified `userId` from `req.user.id`.
import crypto from 'node:crypto';
import { env } from '../../config/env.js';
import { getSupabase } from '../../config/supabase.js';
import { isValidUuid } from '../conversations/conversationService.js';
import {
  DocumentError,
  buildStoragePath,
  countWords,
  validateUploadedFile,
} from './fileValidation.js';
import { extractTextFromBuffer } from './textExtractor.js';

export const MAX_DOCUMENT_TITLE_LENGTH = 200;
export const MAX_DOCUMENT_DESCRIPTION_LENGTH = 1000;
export const DEFAULT_DOCUMENT_LIMIT = 50;
export const MAX_DOCUMENT_LIMIT = 100;
export const SIGNED_URL_EXPIRES_SECONDS = 60;

const DOCUMENT_LIST_COLUMNS =
  'id, project_id, title, description, document_type, file_name, file_extension, mime_type, file_size, source_type, word_count, processing_status, processing_error, indexing_status, indexing_error, indexed_at, created_at, updated_at, metadata';
const DOCUMENT_DETAIL_COLUMNS = `${DOCUMENT_LIST_COLUMNS}, extracted_text, storage_path`;

function validateTitle(rawTitle) {
  if (typeof rawTitle !== 'string') {
    throw new DocumentError('Document title must be a string.', {
      status: 400,
      code: 'INVALID_TITLE',
    });
  }
  const cleaned = rawTitle.replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    throw new DocumentError('Document title cannot be empty.', {
      status: 400,
      code: 'EMPTY_TITLE',
    });
  }
  if (cleaned.length > MAX_DOCUMENT_TITLE_LENGTH) {
    throw new DocumentError(`Document title cannot exceed ${MAX_DOCUMENT_TITLE_LENGTH} characters.`, {
      status: 400,
      code: 'TITLE_TOO_LONG',
    });
  }
  return cleaned;
}

function validateDescription(rawDescription) {
  if (rawDescription === undefined || rawDescription === null) return '';
  if (typeof rawDescription !== 'string') {
    throw new DocumentError('Document description must be a string.', {
      status: 400,
      code: 'INVALID_DESCRIPTION',
    });
  }
  const trimmed = rawDescription.trim();
  if (trimmed.length > MAX_DOCUMENT_DESCRIPTION_LENGTH) {
    throw new DocumentError(
      `Document description cannot exceed ${MAX_DOCUMENT_DESCRIPTION_LENGTH} characters.`,
      { status: 400, code: 'DESCRIPTION_TOO_LONG' },
    );
  }
  return trimmed;
}

function sanitizePublicDocument(row, { includeContent = false } = {}) {
  if (!row) return null;
  const out = {
    id: row.id,
    project_id: row.project_id ?? null,
    title: row.title,
    description: row.description ?? '',
    document_type: row.document_type ?? 'Document',
    file_name: row.file_name ?? null,
    file_extension: row.file_extension ?? null,
    mime_type: row.mime_type ?? null,
    file_size: row.file_size ?? null,
    source_type: row.source_type,
    word_count: row.word_count ?? 0,
    processing_status: row.processing_status,
    processing_error: row.processing_error ?? null,
    indexing_status: row.indexing_status ?? 'pending',
    indexing_error: row.indexing_error ?? null,
    indexed_at: row.indexed_at ?? null,
    has_original_file: Boolean(row.storage_path || row.source_type === 'uploaded'),
    created_at: row.created_at,
    updated_at: row.updated_at,
    metadata: row.metadata ?? {},
  };
  if (includeContent) {
    out.extracted_text = row.extracted_text ?? '';
  }
  return out;
}

function parsePagination(rawLimit, rawOffset) {
  const limit =
    rawLimit === undefined || rawLimit === ''
      ? DEFAULT_DOCUMENT_LIMIT
      : Number.parseInt(String(rawLimit), 10);
  const offset =
    rawOffset === undefined || rawOffset === '' ? 0 : Number.parseInt(String(rawOffset), 10);

  if (Number.isNaN(limit) || limit < 1 || limit > MAX_DOCUMENT_LIMIT) {
    throw new DocumentError(`limit must be an integer between 1 and ${MAX_DOCUMENT_LIMIT}.`, {
      status: 400,
      code: 'INVALID_PAGINATION',
    });
  }
  if (Number.isNaN(offset) || offset < 0) {
    throw new DocumentError('offset must be a non-negative integer.', {
      status: 400,
      code: 'INVALID_PAGINATION',
    });
  }
  return { limit, offset };
}

function handleDbError(error, fallbackMessage) {
  if (!error) return;
  if (error.code === '42P01' || error.code === '42703') {
    throw new DocumentError(
      'Document tables are not initialized yet. Apply supabase/migrations/0005_documents_and_chapters.sql.',
      { status: 503, code: 'SCHEMA_NOT_READY' },
    );
  }
  throw new DocumentError(fallbackMessage, { status: 500, code: 'DATABASE_ERROR' });
}

export function createDocumentService({
  getClient = () => getSupabase(),
  config = env,
  extractor = extractTextFromBuffer,
} = {}) {
  // Prevents duplicate concurrent processing runs for the same document ID.
  const activeProcessingIds = new Set();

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

  function requireValidDocumentId(documentId) {
    if (!isValidUuid(documentId)) {
      throw new DocumentError('Invalid document identifier.', {
        status: 400,
        code: 'INVALID_DOCUMENT_ID',
      });
    }
    return documentId.trim();
  }

  async function verifyOptionalProjectOwnership(supabase, userId, projectId) {
    if (projectId === undefined || projectId === null || projectId === '') {
      return null;
    }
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

  async function uploadDocument({
    userId,
    projectId = null,
    title,
    description = '',
    documentType = 'Document',
    file,
  }) {
    const supabase = requireClient();
    const bucket = config.supabaseStorageBucket || 'winx-documents';

    const validatedFile = validateUploadedFile({
      originalname: file?.originalname,
      mimetype: file?.mimetype,
      buffer: file?.buffer,
      size: file?.size,
      maxBytes: config.maxUploadFileSizeBytes,
    });

    const ownedProjectId = await verifyOptionalProjectOwnership(supabase, userId, projectId);
    const finalTitle =
      typeof title === 'string' && title.trim()
        ? validateTitle(title)
        : validateTitle(validatedFile.safeFilename);
    const finalDescription = validateDescription(description);
    const finalDocType =
      typeof documentType === 'string' && documentType.trim()
        ? documentType.trim().slice(0, 40)
        : 'Document';

    const documentId = crypto.randomUUID();
    const storagePath = buildStoragePath({
      userId,
      projectId: ownedProjectId,
      documentId,
      safeFilename: validatedFile.safeFilename,
    });

    // 1. Store original untouched file in private Supabase Storage bucket.
    const { error: uploadError } = await supabase.storage
      .from(bucket)
      .upload(storagePath, file.buffer, {
        contentType: validatedFile.mimeType,
        upsert: false,
      });

    if (uploadError) {
      throw new DocumentError('Failed to upload file to private storage.', {
        status: 502,
        code: 'STORAGE_UPLOAD_FAILED',
      });
    }

    // 2. Run synchronous text extraction (original file remains intact even if extraction fails).
    let extractedText = '';
    let wordCount = 0;
    let processingStatus = 'completed';
    let processingError = null;

    try {
      const extracted = await extractor({
        buffer: file.buffer,
        extension: validatedFile.extension,
      });
      extractedText = extracted.text;
      wordCount = countWords(extractedText);
    } catch (err) {
      processingStatus = 'failed';
      processingError =
        err instanceof DocumentError
          ? err.message
          : 'Text extraction failed for this document.';
    }

    // 3. Persist database record; clean up orphaned Storage object if DB insert fails.
    const { data, error: insertError } = await supabase
      .from('documents')
      .insert({
        id: documentId,
        user_id: userId,
        project_id: ownedProjectId,
        title: finalTitle,
        description: finalDescription,
        document_type: finalDocType,
        file_name: validatedFile.safeFilename,
        file_extension: validatedFile.extension,
        mime_type: validatedFile.mimeType,
        file_size: validatedFile.fileSize,
        storage_path: storagePath,
        source_type: 'uploaded',
        extracted_text: extractedText,
        word_count: wordCount,
        processing_status: processingStatus,
        processing_error: processingError,
      })
      .select(DOCUMENT_DETAIL_COLUMNS)
      .single();

    if (insertError) {
      await supabase.storage.from(bucket).remove([storagePath]).catch(() => {});
      handleDbError(insertError, 'Unable to save document metadata.');
    }

    return sanitizePublicDocument(data, { includeContent: true });
  }

  async function createTextDocument({
    userId,
    projectId = null,
    title,
    description = '',
    documentType = 'Notes',
    content = '',
  }) {
    const supabase = requireClient();
    const ownedProjectId = await verifyOptionalProjectOwnership(supabase, userId, projectId);
    const finalTitle = validateTitle(title);
    const finalDescription = validateDescription(description);
    const finalDocType =
      typeof documentType === 'string' && documentType.trim()
        ? documentType.trim().slice(0, 40)
        : 'Notes';
    const textContent = typeof content === 'string' ? content.replace(/\r\n/g, '\n') : '';

    const { data, error } = await supabase
      .from('documents')
      .insert({
        user_id: userId,
        project_id: ownedProjectId,
        title: finalTitle,
        description: finalDescription,
        document_type: finalDocType,
        file_extension: '.md',
        mime_type: 'text/markdown',
        file_size: Buffer.byteLength(textContent, 'utf8'),
        storage_path: null,
        source_type: 'created',
        extracted_text: textContent,
        word_count: countWords(textContent),
        processing_status: 'not_required',
        processing_error: null,
      })
      .select(DOCUMENT_DETAIL_COLUMNS)
      .single();

    handleDbError(error, 'Unable to create document.');
    return sanitizePublicDocument(data, { includeContent: true });
  }

  async function listDocuments({
    userId,
    projectId = null,
    documentType = null,
    query = '',
    limit: rawLimit,
    offset: rawOffset,
  }) {
    const supabase = requireClient();
    const { limit, offset } = parsePagination(rawLimit, rawOffset);

    let dbQuery = supabase
      .from('documents')
      .select(DOCUMENT_LIST_COLUMNS, { count: 'exact' })
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (projectId === 'library') {
      dbQuery = dbQuery.is('project_id', null);
    } else if (projectId) {
      if (!isValidUuid(projectId)) {
        throw new DocumentError('Invalid project identifier.', {
          status: 400,
          code: 'INVALID_PROJECT_ID',
        });
      }
      dbQuery = dbQuery.eq('project_id', projectId.trim());
    }

    if (documentType && documentType !== 'All') {
      dbQuery = dbQuery.eq('document_type', String(documentType).trim());
    }

    const cleanedSearch = typeof query === 'string' ? query.trim() : '';
    if (cleanedSearch) {
      const escaped = cleanedSearch.slice(0, 120).replace(/[%_\\]/g, (ch) => `\\${ch}`);
      dbQuery = dbQuery.ilike('title', `%${escaped}%`);
    }

    const { data, error, count } = await dbQuery;
    handleDbError(error, 'Unable to list documents.');

    return {
      documents: (data ?? []).map((row) => sanitizePublicDocument(row, { includeContent: false })),
      pagination: {
        limit,
        offset,
        total: typeof count === 'number' ? count : (data?.length ?? 0),
        hasMore: typeof count === 'number' ? offset + (data?.length ?? 0) < count : false,
      },
    };
  }

  async function getDocumentRow({ userId, documentId }) {
    const supabase = requireClient();
    const id = requireValidDocumentId(documentId);

    const { data, error } = await supabase
      .from('documents')
      .select(DOCUMENT_DETAIL_COLUMNS)
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle();

    handleDbError(error, 'Unable to retrieve document.');
    if (!data) {
      throw new DocumentError('Document not found.', {
        status: 404,
        code: 'DOCUMENT_NOT_FOUND',
      });
    }
    return data;
  }

  async function getDocument({ userId, documentId }) {
    const row = await getDocumentRow({ userId, documentId });
    return sanitizePublicDocument(row, { includeContent: true });
  }

  async function updateDocument({
    userId,
    documentId,
    title,
    description,
    documentType,
    projectId,
    content,
  }) {
    const supabase = requireClient();
    const existing = await getDocumentRow({ userId, documentId });
    const updates = {};

    if (title !== undefined) updates.title = validateTitle(title);
    if (description !== undefined) updates.description = validateDescription(description);
    if (documentType !== undefined && typeof documentType === 'string' && documentType.trim()) {
      updates.document_type = documentType.trim().slice(0, 40);
    }
    if (projectId !== undefined) {
      updates.project_id = await verifyOptionalProjectOwnership(supabase, userId, projectId);
    }
    if (content !== undefined) {
      if (typeof content !== 'string') {
        throw new DocumentError('Document content must be a string.', {
          status: 400,
          code: 'INVALID_CONTENT',
        });
      }
      const normalizedContent = content.replace(/\r\n/g, '\n');
      updates.extracted_text = normalizedContent;
      updates.word_count = countWords(normalizedContent);
      if (existing.source_type === 'created') {
        updates.file_size = Buffer.byteLength(normalizedContent, 'utf8');
      }
    }

    if (Object.keys(updates).length === 0) {
      throw new DocumentError('At least one updatable field is required.', {
        status: 400,
        code: 'EMPTY_UPDATE',
      });
    }

    const { data, error } = await supabase
      .from('documents')
      .update(updates)
      .eq('id', existing.id)
      .eq('user_id', userId)
      .select(DOCUMENT_DETAIL_COLUMNS)
      .single();

    handleDbError(error, 'Unable to update document.');
    return sanitizePublicDocument(data, { includeContent: true });
  }

  async function getDownloadUrl({ userId, documentId }) {
    const supabase = requireClient();
    const row = await getDocumentRow({ userId, documentId });

    if (!row.storage_path) {
      throw new DocumentError('This document was created directly in Winx and has no uploaded binary file.', {
        status: 400,
        code: 'NO_ORIGINAL_FILE',
      });
    }

    const bucket = config.supabaseStorageBucket || 'winx-documents';
    const { data, error } = await supabase.storage
      .from(bucket)
      .createSignedUrl(row.storage_path, SIGNED_URL_EXPIRES_SECONDS, {
        download: row.file_name || `${row.title}${row.file_extension || ''}`,
      });

    if (error || !data?.signedUrl) {
      throw new DocumentError('Unable to generate a signed download URL.', {
        status: 502,
        code: 'STORAGE_SIGN_FAILED',
      });
    }

    return {
      url: data.signedUrl,
      expiresIn: SIGNED_URL_EXPIRES_SECONDS,
      fileName: row.file_name || row.title,
    };
  }

  async function reprocessDocument({ userId, documentId }) {
    const supabase = requireClient();
    const row = await getDocumentRow({ userId, documentId });

    if (row.source_type !== 'uploaded' || !row.storage_path) {
      throw new DocumentError('Only uploaded file documents can be reprocessed.', {
        status: 400,
        code: 'NOT_REPROCESSABLE',
      });
    }

    if (activeProcessingIds.has(row.id) || row.processing_status === 'processing') {
      throw new DocumentError('Document is already being processed.', {
        status: 409,
        code: 'ALREADY_PROCESSING',
      });
    }

    activeProcessingIds.add(row.id);
    const bucket = config.supabaseStorageBucket || 'winx-documents';

    try {
      await supabase
        .from('documents')
        .update({ processing_status: 'processing', processing_error: null })
        .eq('id', row.id)
        .eq('user_id', userId);

      const { data: blob, error: downloadError } = await supabase.storage
        .from(bucket)
        .download(row.storage_path);

      if (downloadError || !blob) {
        throw new DocumentError('Unable to download original file from private storage.', {
          status: 502,
          code: 'STORAGE_DOWNLOAD_FAILED',
        });
      }

      const buffer = Buffer.isBuffer(blob)
        ? blob
        : Buffer.from(await blob.arrayBuffer());

      let extractedText = '';
      let wordCount = 0;
      let status = 'completed';
      let procError = null;

      try {
        const extracted = await extractor({ buffer, extension: row.file_extension });
        extractedText = extracted.text;
        wordCount = countWords(extractedText);
      } catch (err) {
        status = 'failed';
        procError =
          err instanceof DocumentError ? err.message : 'Text extraction failed on reprocess.';
      }

      const { data: updated, error: updateError } = await supabase
        .from('documents')
        .update({
          extracted_text: extractedText,
          word_count: wordCount,
          processing_status: status,
          processing_error: procError,
        })
        .eq('id', row.id)
        .eq('user_id', userId)
        .select(DOCUMENT_DETAIL_COLUMNS)
        .single();

      handleDbError(updateError, 'Unable to update document processing status.');
      return sanitizePublicDocument(updated, { includeContent: true });
    } finally {
      activeProcessingIds.delete(row.id);
    }
  }

  async function deleteDocument({ userId, documentId }) {
    const supabase = requireClient();
    const row = await getDocumentRow({ userId, documentId });

    const { error: deleteError } = await supabase
      .from('documents')
      .delete()
      .eq('id', row.id)
      .eq('user_id', userId);

    handleDbError(deleteError, 'Unable to delete document.');

    if (row.storage_path) {
      const bucket = config.supabaseStorageBucket || 'winx-documents';
      await supabase.storage.from(bucket).remove([row.storage_path]).catch(() => {});
    }

    return { deleted: true, id: row.id };
  }

  return {
    uploadDocument,
    createTextDocument,
    listDocuments,
    getDocument,
    updateDocument,
    getDownloadUrl,
    reprocessDocument,
    deleteDocument,
  };
}

export const defaultDocumentService = createDocumentService();
