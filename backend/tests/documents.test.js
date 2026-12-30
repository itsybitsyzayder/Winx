import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import express from 'express';
import { createAuthenticateMiddleware } from '../src/middleware/authenticate.js';
import {
  buildStoragePath,
  countWords,
  sanitizeFilename,
  validateUploadedFile,
} from '../src/services/documents/fileValidation.js';
import { extractTextFromBuffer } from '../src/services/documents/textExtractor.js';
import { createDocumentService } from '../src/services/documents/documentService.js';
import { createChapterService } from '../src/services/documents/chapterService.js';
import { createDocumentsRoutes } from '../src/routes/documents.routes.js';
import { createChaptersRoutes } from '../src/routes/chapters.routes.js';
import { createProjectsRoutes } from '../src/routes/projects.routes.js';
import { createProjectService } from '../src/services/projects/projectService.js';
import { errorHandler, notFoundHandler } from '../src/middleware/errorHandler.js';

const OWNER_UUID = '11111111-1111-4111-8111-111111111111';
const OTHER_UUID = '22222222-2222-4222-8222-222222222222';
const OWNER_PROJECT_UUID = '33333333-3333-4333-8333-333333333333';
const FOREIGN_PROJECT_UUID = '44444444-4444-4444-8444-444444444444';
const FOREIGN_DOC_UUID = '55555555-5555-4555-8555-555555555555';

function createInMemorySupabaseWithStorage() {
  const db = {
    projects: [],
    documents: [],
    chapters: [],
  };
  const storageObjects = new Map();
  let failNextDocumentInsert = false;
  let tick = 1_700_000_000_000;
  const nextIso = () => new Date((tick += 1000)).toISOString();

  function applyFilters(rows, filters) {
    return rows.filter((row) =>
      filters.every((f) => {
        if (f.type === 'eq') return row[f.col] === f.val;
        if (f.type === 'is') return row[f.col] === f.val;
        if (f.type === 'ilike') {
          const needle = f.val.replace(/^%|%$/g, '').replace(/\\([%_\\])/g, '$1').toLowerCase();
          return String(row[f.col] ?? '').toLowerCase().includes(needle);
        }
        return true;
      }),
    );
  }

  function makeBuilder(table) {
    const state = {
      op: 'select',
      payload: null,
      filters: [],
      orders: [],
      rangeBounds: null,
      limitCount: null,
      wantSingle: false,
      wantMaybeSingle: false,
      wantCount: false,
    };
    const builder = {
      select(_cols, opts) {
        if (opts?.count === 'exact') state.wantCount = true;
        return builder;
      },
      insert(payload) {
        state.op = 'insert';
        state.payload = payload;
        return builder;
      },
      update(payload) {
        state.op = 'update';
        state.payload = payload;
        return builder;
      },
      delete() {
        state.op = 'delete';
        return builder;
      },
      eq(col, val) {
        state.filters.push({ type: 'eq', col, val });
        return builder;
      },
      is(col, val) {
        state.filters.push({ type: 'is', col, val });
        return builder;
      },
      ilike(col, val) {
        state.filters.push({ type: 'ilike', col, val });
        return builder;
      },
      order(col, { ascending = true } = {}) {
        state.orders.push({ col, ascending });
        return builder;
      },
      range(from, to) {
        state.rangeBounds = [from, to];
        return builder;
      },
      limit(n) {
        state.limitCount = n;
        return builder;
      },
      single() {
        state.wantSingle = true;
        return execute();
      },
      maybeSingle() {
        state.wantMaybeSingle = true;
        return execute();
      },
      then(resolve, reject) {
        return execute().then(resolve, reject);
      },
    };

    async function execute() {
      if (state.op === 'insert') {
        if (table === 'documents' && failNextDocumentInsert) {
          failNextDocumentInsert = false;
          return { data: null, error: { message: 'Simulated DB insert failure' } };
        }
        const now = nextIso();
        const row = {
          id: crypto.randomUUID(),
          created_at: now,
          updated_at: now,
          metadata: {},
          ...state.payload,
        };
        db[table].push(row);
        return { data: state.wantSingle || state.wantMaybeSingle ? { ...row } : [{ ...row }], error: null };
      }

      let matched = applyFilters(db[table], state.filters);

      if (state.op === 'update') {
        const now = nextIso();
        const updated = matched.map((row) => {
          Object.assign(row, state.payload, { updated_at: now });
          return { ...row };
        });
        return { data: state.wantMaybeSingle ? (updated[0] ?? null) : updated[0] ?? null, error: null };
      }

      if (state.op === 'delete') {
        const ids = new Set(matched.map((r) => r.id));
        db[table] = db[table].filter((r) => !ids.has(r.id));
        return { data: matched.map((r) => ({ ...r })), error: null };
      }

      const total = matched.length;
      if (state.orders.length > 0) {
        matched = [...matched].sort((a, b) => {
          for (const { col, ascending } of state.orders) {
            const av = a[col] ?? '';
            const bv = b[col] ?? '';
            if (av < bv) return ascending ? -1 : 1;
            if (av > bv) return ascending ? 1 : -1;
          }
          return 0;
        });
      }
      if (state.rangeBounds) {
        matched = matched.slice(state.rangeBounds[0], state.rangeBounds[1] + 1);
      }
      if (state.limitCount !== null) {
        matched = matched.slice(0, state.limitCount);
      }

      const cloned = matched.map((r) => ({ ...r }));
      if (state.wantMaybeSingle) return { data: cloned[0] ?? null, error: null };
      if (state.wantSingle) return { data: cloned[0] ?? null, error: cloned[0] ? null : { message: 'Not found' } };
      return { data: cloned, error: null, ...(state.wantCount ? { count: total } : {}) };
    }

    return builder;
  }

  return {
    db,
    storageObjects,
    setFailNextDocumentInsert(flag) {
      failNextDocumentInsert = flag;
    },
    from(table) {
      return makeBuilder(table);
    },
    storage: {
      from(_bucket) {
        return {
          async upload(path, buffer) {
            storageObjects.set(path, Buffer.from(buffer));
            return { data: { path }, error: null };
          },
          async download(path) {
            const buf = storageObjects.get(path);
            if (!buf) return { data: null, error: { message: 'Not found' } };
            return { data: buf, error: null };
          },
          async createSignedUrl(path, expiresIn) {
            if (!storageObjects.has(path)) return { data: null, error: { message: 'Not found' } };
            return {
              data: { signedUrl: `https://storage.local/signed/${encodeURIComponent(path)}?exp=${expiresIn}` },
              error: null,
            };
          },
          async remove(paths) {
            paths.forEach((p) => storageObjects.delete(p));
            return { data: paths, error: null };
          },
        };
      },
    },
  };
}

describe('Phase 6 File Validation & Text Extraction', () => {
  it('validates supported formats, rejects unsupported extensions, oversized files, and spoofed signatures', () => {
    const validMd = validateUploadedFile({
      originalname: '../../Chapter 01.md',
      mimetype: 'text/markdown',
      buffer: Buffer.from('# Heading\n\nBody text'),
      maxBytes: 1024 * 1024,
    });
    assert.equal(validMd.extension, '.md');
    assert.equal(validMd.safeFilename, 'Chapter-01.md');

    const storagePath = buildStoragePath({
      userId: OWNER_UUID,
      projectId: OWNER_PROJECT_UUID,
      documentId: 'doc-123',
      safeFilename: validMd.safeFilename,
    });
    assert.equal(storagePath.includes('..'), false);
    assert.ok(storagePath.startsWith(`${OWNER_UUID}/${OWNER_PROJECT_UUID}/`));

    // Unsupported executable rejected
    assert.throws(
      () =>
        validateUploadedFile({
          originalname: 'malware.exe',
          mimetype: 'application/octet-stream',
          buffer: Buffer.from('MZ...'),
          maxBytes: 1024 * 1024,
        }),
      (err) => err.status === 400 && err.code === 'UNSUPPORTED_FILE_TYPE',
    );

    // Oversized file rejected
    assert.throws(
      () =>
        validateUploadedFile({
          originalname: 'huge.txt',
          mimetype: 'text/plain',
          buffer: Buffer.from('hello world'),
          size: 20_000_000,
          maxBytes: 10_000_000,
        }),
      (err) => err.status === 413 && err.code === 'FILE_TOO_LARGE',
    );

    // Spoofed PDF signature rejected
    assert.throws(
      () =>
        validateUploadedFile({
          originalname: 'fake.pdf',
          mimetype: 'application/pdf',
          buffer: Buffer.from('NOT A REAL PDF'),
          maxBytes: 1024 * 1024,
        }),
      (err) => err.status === 400 && err.code === 'INVALID_FILE_SIGNATURE',
    );

    // Spoofed DOCX signature rejected
    assert.throws(
      () =>
        validateUploadedFile({
          originalname: 'fake.docx',
          mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          buffer: Buffer.from('NOT A ZIP'),
          maxBytes: 1024 * 1024,
        }),
      (err) => err.status === 400 && err.code === 'INVALID_FILE_SIGNATURE',
    );

    // Binary disguised as .txt rejected
    assert.throws(
      () =>
        validateUploadedFile({
          originalname: 'binary.txt',
          mimetype: 'text/plain',
          buffer: Buffer.from([0x41, 0x00, 0x42]),
          maxBytes: 1024 * 1024,
        }),
      (err) => err.status === 400 && err.code === 'INVALID_TEXT_FILE',
    );

    assert.equal(sanitizeFilename('..\\..\\secret/my draft.txt'), 'my-draft.txt');
    assert.equal(countWords('One   two\n\nthree four.'), 4);
  });

  it('extracts TXT and Markdown accurately and rejects corrupted DOCX/PDF and empty files', async () => {
    const txt = await extractTextFromBuffer({
      buffer: Buffer.from('\uFEFFLine one\r\nLine two'),
      extension: '.txt',
    });
    assert.equal(txt.text, 'Line one\nLine two');

    const md = await extractTextFromBuffer({
      buffer: Buffer.from('# Chapter 1\n\n*Italic* text.'),
      extension: '.md',
    });
    assert.equal(md.text, '# Chapter 1\n\n*Italic* text.');

    await assert.rejects(
      () => extractTextFromBuffer({ buffer: Buffer.from('   \n  '), extension: '.txt' }),
      (err) => err.status === 422 && err.code === 'EMPTY_EXTRACTED_TEXT',
    );

    await assert.rejects(
      () => extractTextFromBuffer({ buffer: Buffer.from('PK\x03\x04corrupted'), extension: '.docx' }),
      (err) => err.status === 422 && err.code === 'DOCX_EXTRACTION_FAILED',
    );

    await assert.rejects(
      () => extractTextFromBuffer({ buffer: Buffer.from('%PDF-1.4 corrupted'), extension: '.pdf' }),
      (err) => err.status === 422 && err.code === 'PDF_EXTRACTION_FAILED',
    );
  });
});

describe('Phase 6 Documents, Chapters, Storage Cleanup & Security Endpoints (mocked DB & Storage)', () => {
  let server;
  let baseUrl;
  let fakeDb;

  before(async () => {
    fakeDb = createInMemorySupabaseWithStorage();

    const mockAuthSupabase = {
      auth: {
        async getUser(token) {
          if (token === 'owner-token') {
            return { data: { user: { id: OWNER_UUID, email: 'owner@example.com' } }, error: null };
          }
          if (token === 'other-token') {
            return { data: { user: { id: OTHER_UUID, email: 'other@example.com' } }, error: null };
          }
          return { data: { user: null }, error: { message: 'invalid token' } };
        },
      },
    };

    const authMiddleware = createAuthenticateMiddleware({
      getClient: () => mockAuthSupabase,
      getOwnerUserId: () => OWNER_UUID,
    });

    const documentService = createDocumentService({
      getClient: () => fakeDb,
      config: { supabaseStorageBucket: 'winx-documents', maxUploadFileSizeBytes: 5 * 1024 * 1024 },
    });
    const chapterService = createChapterService({ getClient: () => fakeDb });
    const projectService = createProjectService({ getClient: () => fakeDb });

    const app = express();
    app.use(express.json());
    app.use('/api/documents', createDocumentsRoutes({ authMiddleware, documentService, indexingService: null }));
    app.use('/api/chapters', createChaptersRoutes({ authMiddleware, chapterService, indexingService: null }));
    app.use('/api/projects', createProjectsRoutes({ authMiddleware, projectService, chapterService }));
    app.use(notFoundHandler);
    app.use(errorHandler);

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  beforeEach(() => {
    fakeDb.db.projects.length = 0;
    fakeDb.db.documents.length = 0;
    fakeDb.db.chapters.length = 0;
    fakeDb.storageObjects.clear();
    fakeDb.setFailNextDocumentInsert(false);

    fakeDb.db.projects.push(
      {
        id: OWNER_PROJECT_UUID,
        user_id: OWNER_UUID,
        name: 'The Glass Meridian',
        description: '',
        instructions: '',
        archived_at: null,
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
        metadata: {},
      },
      {
        id: FOREIGN_PROJECT_UUID,
        user_id: OTHER_UUID,
        name: 'Foreign Project',
        description: '',
        instructions: '',
        archived_at: null,
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
        metadata: {},
      },
    );

    fakeDb.db.documents.push({
      id: FOREIGN_DOC_UUID,
      user_id: OTHER_UUID,
      project_id: FOREIGN_PROJECT_UUID,
      title: 'Secret Foreign Doc',
      description: '',
      document_type: 'Draft',
      file_name: 'secret.txt',
      file_extension: '.txt',
      mime_type: 'text/plain',
      file_size: 12,
      storage_path: `${OTHER_UUID}/library/secret.txt`,
      source_type: 'uploaded',
      extracted_text: 'Top secret',
      word_count: 2,
      processing_status: 'completed',
      processing_error: null,
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
      metadata: {},
    });
  });

  after(() => {
    server.close();
  });

  it('enforces authentication and cross-owner isolation on documents, downloads, and chapters', async () => {
    assert.equal((await fetch(`${baseUrl}/api/documents`)).status, 401);
    assert.equal(
      (await fetch(`${baseUrl}/api/documents`, { headers: { Authorization: 'Bearer other-token' } })).status,
      403,
    );

    const h = { Authorization: 'Bearer owner-token', 'Content-Type': 'application/json' };
    assert.equal((await fetch(`${baseUrl}/api/documents/${FOREIGN_DOC_UUID}`, { headers: h })).status, 404);
    assert.equal((await fetch(`${baseUrl}/api/documents/${FOREIGN_DOC_UUID}/download`, { headers: h })).status, 404);
    assert.equal((await fetch(`${baseUrl}/api/projects/${FOREIGN_PROJECT_UUID}/chapters`, { headers: h })).status, 404);
  });

  it('uploads files to private storage, extracts text, generates signed download URLs, reprocesses, and cleans up on delete', async () => {
    const form = new FormData();
    form.append('file', new Blob(['# Outline\n\nChapter one notes.'], { type: 'text/markdown' }), 'outline.md');
    form.append('title', 'Novel Outline');
    form.append('documentType', 'Reference');
    form.append('projectId', OWNER_PROJECT_UUID);

    const uploadRes = await fetch(`${baseUrl}/api/documents`, {
      method: 'POST',
      headers: { Authorization: 'Bearer owner-token' },
      body: form,
    });
    const uploaded = await uploadRes.json();

    assert.equal(uploadRes.status, 201);
    assert.equal(uploaded.document.title, 'Novel Outline');
    assert.equal(uploaded.document.processing_status, 'completed');
    assert.equal(uploaded.document.word_count, 5);
    assert.equal(uploaded.document.storage_path, undefined); // Never leak internal storage_path
    assert.equal(fakeDb.storageObjects.size, 1);

    // Signed download URL works for owner
    const dlRes = await fetch(`${baseUrl}/api/documents/${uploaded.document.id}/download`, {
      headers: { Authorization: 'Bearer owner-token' },
    });
    const dl = await dlRes.json();
    assert.equal(dlRes.status, 200);
    assert.match(dl.url, /^https:\/\/storage\.local\/signed\//);

    // Reprocess succeeds
    const reprocessRes = await fetch(`${baseUrl}/api/documents/${uploaded.document.id}/reprocess`, {
      method: 'POST',
      headers: { Authorization: 'Bearer owner-token' },
    });
    assert.equal(reprocessRes.status, 200);

    // Delete removes both DB row and Storage object
    const delRes = await fetch(`${baseUrl}/api/documents/${uploaded.document.id}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer owner-token' },
    });
    assert.equal(delRes.status, 200);
    assert.equal(fakeDb.storageObjects.size, 0);
  });

  it('cleans up orphaned Storage objects if database insert fails during upload', async () => {
    fakeDb.setFailNextDocumentInsert(true);
    const form = new FormData();
    form.append('file', new Blob(['Hello orphan test'], { type: 'text/plain' }), 'note.txt');

    const res = await fetch(`${baseUrl}/api/documents`, {
      method: 'POST',
      headers: { Authorization: 'Bearer owner-token' },
      body: form,
    });
    assert.equal(res.status, 500);
    assert.equal(fakeDb.storageObjects.size, 0);
  });

  it('supports direct text document creation, project filtering, and chapter CRUD + server word count + reordering', async () => {
    const h = { Authorization: 'Bearer owner-token', 'Content-Type': 'application/json' };

    // Create direct text document
    const createdDoc = await (
      await fetch(`${baseUrl}/api/documents`, {
        method: 'POST',
        headers: h,
        body: JSON.stringify({
          title: 'Character Sheet',
          projectId: OWNER_PROJECT_UUID,
          content: 'Elena Vance is a cartographer.',
        }),
      })
    ).json();
    assert.equal(createdDoc.document.source_type, 'created');
    assert.equal(createdDoc.document.processing_status, 'not_required');
    assert.equal(createdDoc.document.word_count, 5);

    // Create 2 chapters (server calculates word count, ignores any spoofed count)
    const ch1 = (
      await (
        await fetch(`${baseUrl}/api/projects/${OWNER_PROJECT_UUID}/chapters`, {
          method: 'POST',
          headers: h,
          body: JSON.stringify({
            title: 'Low Tide',
            content: 'First paragraph.\n\nSecond paragraph here.',
            word_count: 99999,
          }),
        })
      ).json()
    ).chapter;
    const ch2 = (
      await (
        await fetch(`${baseUrl}/api/projects/${OWNER_PROJECT_UUID}/chapters`, {
          method: 'POST',
          headers: h,
          body: JSON.stringify({
            title: 'Bell Tower',
            content: 'Third scene.',
          }),
        })
      ).json()
    ).chapter;

    assert.equal(ch1.word_count, 5);
    assert.equal(ch1.sort_order, 0);
    assert.equal(ch2.sort_order, 1);

    // Edit chapter preserves exact content and updates server word count
    const edited = (
      await (
        await fetch(`${baseUrl}/api/chapters/${ch1.id}`, {
          method: 'PATCH',
          headers: h,
          body: JSON.stringify({
            content: '# Low Tide\n\nExact line breaks preserved.',
            status: 'revised',
          }),
        })
      ).json()
    ).chapter;
    assert.equal(edited.content, '# Low Tide\n\nExact line breaks preserved.');
    assert.equal(edited.word_count, 7);
    assert.equal(edited.status, 'revised');

    // Reorder chapters [ch2, ch1]
    const reordered = await (
      await fetch(`${baseUrl}/api/projects/${OWNER_PROJECT_UUID}/chapters/reorder`, {
        method: 'POST',
        headers: h,
        body: JSON.stringify({ chapterIds: [ch2.id, ch1.id] }),
      })
    ).json();
    assert.equal(reordered.chapters[0].id, ch2.id);
    assert.equal(reordered.chapters[1].id, ch1.id);

    // Delete chapter
    const delCh = await fetch(`${baseUrl}/api/chapters/${ch2.id}`, { method: 'DELETE', headers: h });
    assert.equal(delCh.status, 200);
  });
});
