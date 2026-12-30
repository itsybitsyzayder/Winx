// Strict file validation, binary signature verification, filename sanitization,
// safe storage path generation, and server-side word counting for Phase 6.
import path from 'node:path';

export class DocumentError extends Error {
  constructor(message, { status = 500, code = 'DOCUMENT_ERROR' } = {}) {
    super(message);
    this.name = 'DocumentError';
    this.status = status;
    this.code = code;
  }
}

export const SUPPORTED_EXTENSIONS = Object.freeze({
  '.txt': {
    extension: '.txt',
    canonicalMime: 'text/plain',
    allowedMimes: new Set(['text/plain', 'application/octet-stream', '']),
    signature: 'text',
  },
  '.md': {
    extension: '.md',
    canonicalMime: 'text/markdown',
    allowedMimes: new Set(['text/markdown', 'text/x-markdown', 'text/plain', 'application/octet-stream', '']),
    signature: 'text',
  },
  '.markdown': {
    extension: '.markdown',
    canonicalMime: 'text/markdown',
    allowedMimes: new Set(['text/markdown', 'text/x-markdown', 'text/plain', 'application/octet-stream', '']),
    signature: 'text',
  },
  '.docx': {
    extension: '.docx',
    canonicalMime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    allowedMimes: new Set([
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/zip',
      'application/octet-stream',
    ]),
    signature: 'zip',
  },
  '.pdf': {
    extension: '.pdf',
    canonicalMime: 'application/pdf',
    allowedMimes: new Set(['application/pdf', 'application/octet-stream']),
    signature: 'pdf',
  },
});

export function countWords(text) {
  if (typeof text !== 'string') return 0;
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function sanitizeFilename(rawName) {
  const base = path.basename(String(rawName ?? 'document')).replace(/[\x00-\x1f\x7f]/g, '');
  const ext = path.extname(base).toLowerCase();
  const stem = path.basename(base, path.extname(base));
  const safeStem = stem
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

  return `${safeStem || 'document'}${ext}`;
}

export function buildStoragePath({ userId, projectId, documentId, safeFilename }) {
  const scopeFolder = projectId ? projectId : 'library';
  return `${userId}/${scopeFolder}/${documentId}-${safeFilename}`;
}

function hasPdfSignature(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 5) return false;
  return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
}

function hasZipSignature(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return false;
  return buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04;
}

function isLikelyPlainText(buffer) {
  if (!Buffer.isBuffer(buffer)) return false;
  // Reject binary payloads containing NUL bytes within the first 8 KB.
  const sampleLen = Math.min(buffer.length, 8192);
  for (let i = 0; i < sampleLen; i += 1) {
    if (buffer[i] === 0x00) return false;
  }
  return true;
}

export function validateUploadedFile({ originalname, mimetype = '', buffer, size, maxBytes }) {
  if (!buffer || !Buffer.isBuffer(buffer)) {
    throw new DocumentError('No file payload received.', {
      status: 400,
      code: 'MISSING_FILE',
    });
  }

  const actualSize = typeof size === 'number' ? size : buffer.length;
  if (actualSize <= 0) {
    throw new DocumentError('Uploaded file is empty.', {
      status: 400,
      code: 'EMPTY_FILE',
    });
  }

  if (maxBytes && actualSize > maxBytes) {
    const maxMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    throw new DocumentError(`File exceeds the maximum upload size of ${maxMb} MB.`, {
      status: 413,
      code: 'FILE_TOO_LARGE',
    });
  }

  const ext = path.extname(String(originalname ?? '')).toLowerCase();
  const format = SUPPORTED_EXTENSIONS[ext];
  if (!format) {
    throw new DocumentError(
      `Unsupported file format "${ext || 'unknown'}". Supported formats: .txt, .md, .markdown, .docx, .pdf.`,
      { status: 400, code: 'UNSUPPORTED_FILE_TYPE' },
    );
  }

  const normalizedMime = String(mimetype ?? '').split(';')[0].trim().toLowerCase();
  if (normalizedMime && !format.allowedMimes.has(normalizedMime)) {
    throw new DocumentError(
      `File MIME type "${normalizedMime}" does not match extension "${ext}".`,
      { status: 400, code: 'MIME_TYPE_MISMATCH' },
    );
  }

  // Binary signature verification (do not trust browser extension/MIME alone).
  if (format.signature === 'pdf' && !hasPdfSignature(buffer)) {
    throw new DocumentError('File content does not match a valid PDF signature.', {
      status: 400,
      code: 'INVALID_FILE_SIGNATURE',
    });
  }
  if (format.signature === 'zip' && !hasZipSignature(buffer)) {
    throw new DocumentError('File content does not match a valid DOCX archive signature.', {
      status: 400,
      code: 'INVALID_FILE_SIGNATURE',
    });
  }
  if (format.signature === 'text' && !isLikelyPlainText(buffer)) {
    throw new DocumentError('File appears to contain binary data rather than UTF-8 text.', {
      status: 400,
      code: 'INVALID_TEXT_FILE',
    });
  }

  return {
    safeFilename: sanitizeFilename(originalname),
    extension: format.extension,
    mimeType: format.canonicalMime,
    fileSize: actualSize,
  };
}
