import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import express from 'express';
import { createAuthenticateMiddleware } from '../src/middleware/authenticate.js';
import { chunkText, computeContentHash } from '../src/services/retrieval/chunkingService.js';
import {
  createEmbeddingService,
  validateVector,
} from '../src/services/retrieval/embeddingService.js';
import { createIndexingService } from '../src/services/retrieval/indexingService.js';
import {
  createHybridSearchService,
  fuseRankedResults,
} from '../src/services/retrieval/hybridSearchService.js';
import { buildRetrievalContext } from '../src/services/retrieval/contextBuilder.js';
import { createKnowledgeRoutes } from '../src/routes/knowledge.routes.js';
import { createChatRoutes } from '../src/routes/chat.routes.js';
import { createConversationService } from '../src/services/conversations/conversationService.js';
import { createProjectService } from '../src/services/projects/projectService.js';
import { createProviderFactory } from '../src/services/ai/providerFactory.js';
import { createChatService } from '../src/services/chat/chatService.js';
import { errorHandler, notFoundHandler } from '../src/middleware/errorHandler.js';

const OWNER_UUID = '11111111-1111-4111-8111-111111111111';
const OTHER_UUID = '22222222-2222-4222-8222-222222222222';
const PROJ_A_UUID = '33333333-3333-4333-8333-333333333333';
const PROJ_B_UUID = '44444444-4444-4444-8444-444444444444';
const DOC_GENERAL_UUID = '55555555-5555-4555-8555-555555555555';
const CHAP_A_UUID = '66666666-6666-4666-8666-666666666666';
const CHAP_B_UUID = '77777777-7777-4777-8777-777777777777';

function makeUnitVec(seed = 1, dims = 4) {
  const arr = Array.from({ length: dims }, (_, i) => (i === seed % dims ? 1 : 0));
  return arr;
}

function cosineSim(a, b) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (!na || !nb) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

function parsePgVector(str) {
  return JSON.parse(str);
}

function createInMemoryRagSupabase() {
  const db = {
    projects: [],
    conversations: [],
    messages: [],
    documents: [],
    chapters: [],
    knowledge_chunks: [],
  };
  let tick = 1_700_000_000_000;
  const nextIso = () => new Date((tick += 1000)).toISOString();

  function applyFilters(rows, filters) {
    return rows.filter((row) =>
      filters.every((f) => {
        if (f.type === 'eq') return row[f.col] === f.val;
        if (f.type === 'is') return row[f.col] === f.val;
        return true;
      }),
    );
  }

  function makeBuilder(table) {
    const state = {
      op: 'select',
      payload: null,
      filters: [],
      limitCount: null,
      wantSingle: false,
      wantMaybeSingle: false,
      wantCount: false,
      headOnly: false,
    };
    const builder = {
      select(_cols, opts) {
        if (opts?.count === 'exact') state.wantCount = true;
        if (opts?.head) state.headOnly = true;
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
        const items = Array.isArray(state.payload) ? state.payload : [state.payload];
        const inserted = items.map((item) => {
          const now = nextIso();
          const row = { id: crypto.randomUUID(), created_at: now, updated_at: now, ...item };
          db[table].push(row);
          return { ...row };
        });
        return {
          data: state.wantSingle || state.wantMaybeSingle ? inserted[0] : inserted,
          error: null,
        };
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
        return { data: matched, error: null };
      }

      const total = matched.length;
      if (state.headOnly) {
        return { data: null, count: total, error: null };
      }
      if (state.limitCount !== null) matched = matched.slice(0, state.limitCount);
      const cloned = matched.map((r) => ({ ...r }));
      if (state.wantMaybeSingle) return { data: cloned[0] ?? null, error: null };
      if (state.wantSingle) return { data: cloned[0] ?? null, error: cloned[0] ? null : { message: 'Not found' } };
      return { data: cloned, error: null, ...(state.wantCount ? { count: total } : {}) };
    }

    return builder;
  }

  return {
    db,
    from(table) {
      return makeBuilder(table);
    },
    async rpc(fnName, params) {
      if (fnName === 'match_knowledge_chunks') {
        const queryVec = parsePgVector(params.p_query_embedding);
        const rows = db.knowledge_chunks
          .filter((kc) => {
            if (kc.user_id !== params.p_user_id) return false;
            if (kc.embedding_model !== params.p_embedding_model) return false;
            if (kc.embedding_dimensions !== params.p_embedding_dimensions) return false;
            if (params.p_project_id === null) return kc.project_id === null;
            return kc.project_id === params.p_project_id;
          })
          .map((kc) => ({
            ...kc,
            similarity: cosineSim(parsePgVector(kc.embedding), queryVec),
          }))
          .filter((kc) => kc.similarity >= (params.p_min_similarity ?? 0.3))
          .sort((a, b) => b.similarity - a.similarity)
          .slice(0, params.p_match_count ?? 12);
        return { data: rows, error: null };
      }

      if (fnName === 'search_knowledge_chunks_keyword') {
        const stopWords = new Set([
          'the', 'and', 'for', 'about', 'tell', 'what', 'where', 'when',
          'with', 'from', 'this', 'that', 'into', 'inside', 'have', 'was',
        ]);
        const words = String(params.p_query ?? '')
          .toLowerCase()
          .split(/\W+/)
          .filter((w) => w.length > 2 && !stopWords.has(w));
        const rows = db.knowledge_chunks
          .filter((kc) => {
            if (kc.user_id !== params.p_user_id) return false;
            if (params.p_project_id === null) return kc.project_id === null;
            return kc.project_id === params.p_project_id;
          })
          .map((kc) => {
            const lower = kc.content.toLowerCase();
            const hits = words.filter((w) => lower.includes(w)).length;
            return { ...kc, rank: hits };
          })
          .filter((kc) => kc.rank > 0)
          .sort((a, b) => b.rank - a.rank)
          .slice(0, params.p_match_count ?? 12);
        return { data: rows, error: null };
      }

      return { data: [], error: null };
    },
  };
}

describe('Phase 7 Chunking, Embeddings & Hybrid RRF Unit Tests', () => {
  it('chunks short and long Markdown text preserving headings, overlap, ordering, and metadata', () => {
    assert.deepEqual(chunkText({ text: '   ' }), []);

    const md = [
      '# Prologue',
      'Elena opened the brass astrolabe at dawn. The harbor mist rolled across the wooden pier.',
      '## The Bell Tower',
      'Sentence one about the rusted hatch. '.repeat(25),
    ].join('\n\n');

    const chunks = chunkText({
      text: md,
      maxTokens: 90,
      overlapTokens: 15,
      sourceMetadata: { sourceType: 'chapter', title: 'Low Tide' },
    });

    assert.ok(chunks.length >= 3);
    assert.equal(chunks[0].chunkIndex, 0);
    assert.equal(chunks[0].metadata.heading, 'Prologue');
    assert.equal(chunks[0].metadata.title, 'Low Tide');
    assert.ok(chunks.some((c) => c.metadata.heading === 'The Bell Tower'));
    for (let i = 0; i < chunks.length; i += 1) {
      assert.equal(chunks[i].chunkIndex, i);
    }

    assert.equal(computeContentHash('hello\r\nworld'), computeContentHash('hello\nworld'));
  });

  it('validates embedding dimensions, batching, missing credentials, and provider errors', async () => {
    const unconfigured = createEmbeddingService({
      config: { geminiApiKey: '', openaiApiKey: '', embeddingDimensions: 4 },
    });
    assert.equal(unconfigured.getStatus().configured, false);
    await assert.rejects(
      () => unconfigured.embedTexts(['hello']),
      (err) => err.status === 503 && err.code === 'EMBEDDING_NOT_CONFIGURED',
    );

    assert.throws(
      () => validateVector([1, 2], 4),
      (err) => err.status === 502 && err.code === 'INVALID_EMBEDDING_DIMENSIONS',
    );

    let batchCalls = 0;
    const openaiEmbed = createEmbeddingService({
      config: { openaiApiKey: 'mock-key', geminiApiKey: '', embeddingProvider: 'openai', embeddingDimensions: 4 },
      batchSize: 2,
      openaiClientFactory: () => ({
        embeddings: {
          async create({ input, dimensions }) {
            batchCalls += 1;
            assert.equal(dimensions, 4);
            return {
              data: input.map((_, idx) => ({ embedding: makeUnitVec(idx, 4) })),
            };
          },
        },
      }),
    });
    const res = await openaiEmbed.embedTexts(['a', 'b', 'c']);
    assert.equal(batchCalls, 2);
    assert.equal(res.vectors.length, 3);
    assert.equal(res.model, 'text-embedding-3-small');
  });

  it('merges semantic and keyword results with RRF, deduplicates, and filters below threshold', () => {
    const fused = fuseRankedResults({
      vectorResults: [
        { id: 'c1', content: 'A', similarity: 0.9, chunk_index: 0 },
        { id: 'c2', content: 'B', similarity: 0.7, chunk_index: 1 },
      ],
      keywordResults: [
        { id: 'c2', content: 'B', rank: 0.8, chunk_index: 1 },
        { id: 'c3', content: 'C', rank: 0.5, chunk_index: 2 },
      ],
      limit: 3,
      minRrfScore: 0.01,
    });

    // c2 appears in BOTH lists so RRF ranks it #1, and deduplicates it.
    assert.equal(fused.length, 3);
    assert.equal(fused[0].id, 'c2');

    // Empty when below relevance threshold
    const empty = fuseRankedResults({
      vectorResults: [{ id: 'c1', content: 'A', similarity: 0.4, chunk_index: 0 }],
      keywordResults: [],
      minRrfScore: 0.5,
    });
    assert.equal(empty.length, 0);
  });

  it('frames retrieved context as untrusted data and produces zero fabricated citations when empty', () => {
    const empty = buildRetrievalContext({ passages: [] });
    assert.equal(empty.contextText, '');
    assert.deepEqual(empty.sources, []);

    const built = buildRetrievalContext({
      passages: [
        {
          id: 'c1',
          source_type: 'chapter',
          chapter_id: CHAP_A_UUID,
          project_id: PROJ_A_UUID,
          chunk_index: 0,
          content: 'Elena hid the astrolabe beneath the floorboards.',
          metadata: { title: 'Low Tide', chapterNumber: 1, heading: 'The Pier' },
        },
      ],
      maxTokens: 500,
    });
    assert.match(built.contextText, /<<<RETRIEVED_KNOWLEDGE>>>/);
    assert.equal(built.sources.length, 1);
    assert.equal(built.sources[0].title, 'Low Tide');
    assert.equal(built.sources[0].chapterNumber, 1);
  });
});

describe('Phase 7 Indexing, Strict Project Isolation, Knowledge API & Chat RAG Integration', () => {
  let server;
  let baseUrl;
  let fakeDb;
  let capturedSystemInstructions = [];

  before(async () => {
    fakeDb = createInMemoryRagSupabase();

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

    // Deterministic 4-dim mock embeddings based on keywords so semantic search is verifiable.
    const embedForText = (text) => {
      const lower = String(text).toLowerCase();
      if (lower.includes('astrolabe')) return [1, 0, 0, 0];
      if (lower.includes('starship')) return [0, 1, 0, 0];
      if (lower.includes('recipe')) return [0, 0, 1, 0];
      return [0, 0, 0, 1];
    };

    const embeddingService = createEmbeddingService({
      config: {
        geminiApiKey: 'mock-key',
        openaiApiKey: '',
        embeddingProvider: 'gemini',
        embeddingModel: 'gemini-embedding-001',
        embeddingDimensions: 4,
      },
      geminiClientFactory: () => ({
        models: {
          async embedContent({ contents }) {
            return { embeddings: [{ values: embedForText(contents) }] };
          },
        },
      }),
    });

    const indexingService = createIndexingService({ getClient: () => fakeDb, embeddingService });
    const hybridSearchService = createHybridSearchService({ getClient: () => fakeDb, embeddingService });
    const conversationService = createConversationService({ getClient: () => fakeDb });
    const projectService = createProjectService({ getClient: () => fakeDb });

    const mockChatConfig = { openaiApiKey: 'mock-key', geminiApiKey: '', aiRequestTimeoutMs: 10_000 };
    const mockAdapter = {
      id: 'openai',
      name: 'OpenAI',
      async generate({ systemInstruction }) {
        capturedSystemInstructions.push(systemInstruction);
        return { text: 'Grounded answer.', usage: { totalTokens: 15 } };
      },
      async stream({ systemInstruction, onDelta }) {
        capturedSystemInstructions.push(systemInstruction);
        onDelta('Grounded ');
        onDelta('stream.');
        return { text: 'Grounded stream.', usage: { totalTokens: 15 } };
      },
    };
    const providerFactory = createProviderFactory({
      config: mockChatConfig,
      adapterOverrides: { openai: mockAdapter },
    });
    const chatService = createChatService({ config: mockChatConfig, providerFactory });

    const app = express();
    app.use(express.json());
    app.use('/api/knowledge', createKnowledgeRoutes({ authMiddleware, indexingService, hybridSearchService }));
    app.use(
      '/api/chat',
      createChatRoutes({
        authMiddleware,
        chatService,
        conversationService,
        projectService,
        hybridSearchService,
        memoryRetrievalService: null,
        personalizationService: null,
        storyRetrievalService: null,
      }),
    );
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
    fakeDb.db.conversations.length = 0;
    fakeDb.db.messages.length = 0;
    fakeDb.db.documents.length = 0;
    fakeDb.db.chapters.length = 0;
    fakeDb.db.knowledge_chunks.length = 0;
    capturedSystemInstructions = [];

    fakeDb.db.projects.push(
      { id: PROJ_A_UUID, user_id: OWNER_UUID, name: 'Novel Alpha', instructions: 'ALPHA_STYLE', archived_at: null },
      { id: PROJ_B_UUID, user_id: OWNER_UUID, name: 'SciFi Beta', instructions: 'BETA_STYLE', archived_at: null },
    );

    fakeDb.db.documents.push({
      id: DOC_GENERAL_UUID,
      user_id: OWNER_UUID,
      project_id: null,
      title: 'General Cooking Notes',
      document_type: 'Notes',
      extracted_text: 'Sourdough bread recipe requires 70 percent hydration.',
      processing_status: 'not_required',
      indexing_status: 'pending',
      source_version: 1,
    });

    fakeDb.db.chapters.push(
      {
        id: CHAP_A_UUID,
        user_id: OWNER_UUID,
        project_id: PROJ_A_UUID,
        title: 'The Harbor Pier',
        chapter_number: 1,
        content: 'Elena hid the brass astrolabe inside the harbor lighthouse.',
        indexing_status: 'pending',
        source_version: 1,
      },
      {
        id: CHAP_B_UUID,
        user_id: OWNER_UUID,
        project_id: PROJ_B_UUID,
        title: 'Orbital Launch',
        chapter_number: 1,
        content: 'The starship reactor ignited above Europa.',
        indexing_status: 'pending',
        source_version: 1,
      },
    );
  });

  after(() => {
    server.close();
  });

  it('indexes sources, skips unchanged content, deletes index without deleting source, and reports stats', async () => {
    const h = { Authorization: 'Bearer owner-token', 'Content-Type': 'application/json' };

    // Unauthenticated rejected
    assert.equal((await fetch(`${baseUrl}/api/knowledge/stats`)).status, 401);
    assert.equal(
      (await fetch(`${baseUrl}/api/knowledge/stats`, { headers: { Authorization: 'Bearer other-token' } })).status,
      403,
    );

    // Index general doc
    const idx1 = await (
      await fetch(`${baseUrl}/api/knowledge/documents/${DOC_GENERAL_UUID}/index`, { method: 'POST', headers: h })
    ).json();
    assert.equal(idx1.indexingStatus, 'completed');
    assert.equal(idx1.skipped, false);
    assert.equal(idx1.chunkCount, 1);

    // Second index call skips unchanged content
    const idx2 = await (
      await fetch(`${baseUrl}/api/knowledge/documents/${DOC_GENERAL_UUID}/index`, { method: 'POST', headers: h })
    ).json();
    assert.equal(idx2.skipped, true);
    assert.equal(idx2.reason, 'unchanged');

    // Stats report 1 chunk
    const stats = await (await fetch(`${baseUrl}/api/knowledge/stats`, { headers: h })).json();
    assert.equal(stats.totalChunks, 1);

    // Delete index removes chunks ONLY; original document remains intact
    const del = await (
      await fetch(`${baseUrl}/api/knowledge/sources/${DOC_GENERAL_UUID}/index?sourceType=document`, {
        method: 'DELETE',
        headers: h,
      })
    ).json();
    assert.equal(del.deleted, true);
    assert.equal(fakeDb.db.knowledge_chunks.length, 0);
    assert.equal(fakeDb.db.documents.length, 1);
  });

  it('enforces strict Project A vs Project B vs General RAG isolation and attaches accurate sources in chat', async () => {
    const h = { Authorization: 'Bearer owner-token', 'Content-Type': 'application/json' };

    // Index all three sources (general doc, Project A chapter, Project B chapter)
    await fetch(`${baseUrl}/api/knowledge/documents/${DOC_GENERAL_UUID}/index`, { method: 'POST', headers: h });
    await fetch(`${baseUrl}/api/knowledge/chapters/${CHAP_A_UUID}/index`, { method: 'POST', headers: h });
    await fetch(`${baseUrl}/api/knowledge/chapters/${CHAP_B_UUID}/index`, { method: 'POST', headers: h });

    // 1. Project A chat asking about astrolabe retrieves ONLY Project A chapter + keeps ALPHA_STYLE
    const chatA = await (
      await fetch(`${baseUrl}/api/chat/completions`, {
        method: 'POST',
        headers: h,
        body: JSON.stringify({
          model: 'openai:gpt-4o',
          projectId: PROJ_A_UUID,
          messages: [{ role: 'user', content: 'Where did Elena hide the astrolabe?' }],
          stream: false,
        }),
      })
    ).json();

    assert.equal(chatA.sources.length, 1);
    assert.equal(chatA.sources[0].sourceId, CHAP_A_UUID);
    assert.match(capturedSystemInstructions[0], /ALPHA_STYLE/);
    assert.match(capturedSystemInstructions[0], /brass astrolabe/);
    assert.equal(capturedSystemInstructions[0].includes('starship'), false);
    assert.equal(capturedSystemInstructions[0].includes('Sourdough'), false);

    // 2. Project A chat asking about starship (which belongs to Project B) MUST NOT retrieve Project B
    const crossA = await (
      await fetch(`${baseUrl}/api/chat/completions`, {
        method: 'POST',
        headers: h,
        body: JSON.stringify({
          model: 'openai:gpt-4o',
          projectId: PROJ_A_UUID,
          messages: [{ role: 'user', content: 'Tell me about the starship reactor' }],
          stream: false,
        }),
      })
    ).json();
    assert.equal(crossA.sources.length, 0);
    assert.equal(capturedSystemInstructions[1].includes('starship reactor ignited'), false);

    // 3. General conversation MUST NOT retrieve Project A or Project B chapters, only General doc
    const generalRecipe = await (
      await fetch(`${baseUrl}/api/chat/completions`, {
        method: 'POST',
        headers: h,
        body: JSON.stringify({
          model: 'openai:gpt-4o',
          messages: [{ role: 'user', content: 'What hydration for the sourdough recipe?' }],
          stream: false,
        }),
      })
    ).json();
    assert.equal(generalRecipe.sources.length, 1);
    assert.equal(generalRecipe.sources[0].sourceId, DOC_GENERAL_UUID);

    const generalAstrolabe = await (
      await fetch(`${baseUrl}/api/chat/completions`, {
        method: 'POST',
        headers: h,
        body: JSON.stringify({
          model: 'openai:gpt-4o',
          messages: [{ role: 'user', content: 'Where is the astrolabe?' }],
          stream: false,
        }),
      })
    ).json();
    assert.equal(generalAstrolabe.sources.length, 0);
  });
});
