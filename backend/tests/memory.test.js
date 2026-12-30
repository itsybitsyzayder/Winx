import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {
  containsSensitiveSecret,
  validateMemoryContent,
} from '../src/services/memory/memoryConstants.js';
import {
  analyzeCandidateAgainstExisting,
  computeSimilarity,
} from '../src/services/memory/dedupAndConflictService.js';
import { createMemoryService } from '../src/services/memory/memoryService.js';
import {
  createMemoryExtractionService,
  parseExtractionJson,
  validateExtractedCandidates,
} from '../src/services/memory/memoryExtractionService.js';
import { createMemoryRetrievalService } from '../src/services/memory/memoryRetrievalService.js';
import { buildMemoryContext } from '../src/services/memory/memoryContextBuilder.js';
import { createMemoriesRoutes } from '../src/routes/memories.routes.js';
import { createChatRoutes } from '../src/routes/chat.routes.js';
import { createChatService } from '../src/services/chat/chatService.js';
import { createConversationService } from '../src/services/conversations/conversationService.js';
import { createProjectService } from '../src/services/projects/projectService.js';
import { createHybridSearchService } from '../src/services/retrieval/hybridSearchService.js';
import { createAuthenticateMiddleware } from '../src/middleware/authenticate.js';
import { errorHandler, notFoundHandler } from '../src/middleware/errorHandler.js';

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';
const PROJ_A_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PROJ_B_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CONV_A_ID = 'c1111111-1111-4111-8111-111111111111';
const CONV_B_ID = 'c2222222-2222-4222-8222-222222222222';
const CONV_GEN_ID = 'c3333333-3333-4333-8333-333333333333';
const MSG_1_ID = 'd1111111-1111-4111-8111-111111111111';
const MSG_2_ID = 'd2222222-2222-4222-8222-222222222222';

function makeUuid(n) {
  return `eeeeeeee-eeee-4eee-8eee-${String(n).padStart(12, '0')}`;
}

function createInMemorySupabase() {
  let idSeq = 1;
  const db = {
    projects: [
      {
        id: PROJ_A_ID,
        user_id: OWNER_ID,
        name: 'Novel Alpha',
        description: '',
        instructions: 'Write in close third-person POV.',
        archived_at: null,
        metadata: {},
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      {
        id: PROJ_B_ID,
        user_id: OWNER_ID,
        name: 'Sci-Fi Beta',
        description: '',
        instructions: 'Use hard sci-fi terminology.',
        archived_at: null,
        metadata: {},
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ],
    conversations: [
      {
        id: CONV_A_ID,
        user_id: OWNER_ID,
        project_id: PROJ_A_ID,
        title: 'Alpha Character Brainstorm',
        title_is_custom: true,
        archived_at: null,
        last_memory_extracted_at: null,
        last_memory_extracted_message_id: null,
        metadata: {},
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        last_message_at: new Date().toISOString(),
      },
      {
        id: CONV_B_ID,
        user_id: OWNER_ID,
        project_id: PROJ_B_ID,
        title: 'Beta Reactor Notes',
        title_is_custom: true,
        archived_at: null,
        last_memory_extracted_at: null,
        last_memory_extracted_message_id: null,
        metadata: {},
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        last_message_at: new Date().toISOString(),
      },
      {
        id: CONV_GEN_ID,
        user_id: OWNER_ID,
        project_id: null,
        title: 'General Writing Chat',
        title_is_custom: true,
        archived_at: null,
        last_memory_extracted_at: null,
        last_memory_extracted_message_id: null,
        metadata: {},
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        last_message_at: new Date().toISOString(),
      },
    ],
    messages: [
      {
        id: MSG_1_ID,
        conversation_id: CONV_A_ID,
        user_id: OWNER_ID,
        role: 'user',
        content: 'My protagonist Elena has two older brothers and I prefer simple English in academic writing.',
        status: 'completed',
        created_at: '2026-12-30T10:00:00.000Z',
        updated_at: '2026-12-30T10:00:00.000Z',
        metadata: {},
      },
      {
        id: MSG_2_ID,
        conversation_id: CONV_A_ID,
        user_id: OWNER_ID,
        role: 'assistant',
        content: 'Got it — Elena has two older brothers and we will keep academic writing clear and simple.',
        status: 'completed',
        created_at: '2026-12-30T10:00:05.000Z',
        updated_at: '2026-12-30T10:00:05.000Z',
        metadata: {},
      },
    ],
    memories: [],
    memory_sources: [],
    memory_history: [],
    knowledge_chunks: [],
  };

  function makeBuilder(table) {
    let op = 'select';
    let payload = null;
    const filters = [];
    let orderSpec = null;
    let rangeSpec = null;
    let limitCount = null;
    let singleMode = null;

    function applyFilters(rows) {
      return rows.filter((row) =>
        filters.every((f) => {
          if (f.type === 'eq') return row[f.col] === f.val;
          if (f.type === 'is') return row[f.col] === f.val;
          if (f.type === 'in') return f.val.includes(row[f.col]);
          return true;
        }),
      );
    }

    async function exec() {
      const store = db[table];
      if (!store) return { data: null, error: new Error(`Unknown table ${table}`) };

      if (op === 'insert') {
        const rows = (Array.isArray(payload) ? payload : [payload]).map((item) => {
          const now = new Date().toISOString();
          return {
            id: item.id || makeUuid(idSeq++),
            created_at: item.created_at || now,
            updated_at: item.updated_at || now,
            changed_at: item.changed_at || now,
            ...item,
          };
        });
        store.push(...rows);
        return { data: singleMode ? rows[0] : rows, error: null };
      }

      if (op === 'update') {
        const matched = applyFilters(store);
        matched.forEach((row) => Object.assign(row, payload));
        return { data: singleMode ? matched[0] ?? null : matched, error: null };
      }

      if (op === 'delete') {
        const toDelete = new Set(applyFilters(store));
        // Emulate ON DELETE CASCADE for memories -> memory_sources & memory_history
        if (table === 'memories') {
          const deletedIds = new Set([...toDelete].map((m) => m.id));
          db.memory_sources = db.memory_sources.filter((s) => !deletedIds.has(s.memory_id));
          db.memory_history = db.memory_history.filter((h) => !deletedIds.has(h.memory_id));
        }
        db[table] = store.filter((r) => !toDelete.has(r));
        return { data: [...toDelete], error: null };
      }

      let rows = [...applyFilters(store)];
      if (orderSpec) {
        const { col, ascending } = orderSpec;
        rows.sort((a, b) => {
          const av = a[col] ?? '';
          const bv = b[col] ?? '';
          return ascending ? (av > bv ? 1 : av < bv ? -1 : 0) : av < bv ? 1 : av > bv ? -1 : 0;
        });
      }
      if (rangeSpec) {
        rows = rows.slice(rangeSpec[0], rangeSpec[1] + 1);
      } else if (limitCount !== null) {
        rows = rows.slice(0, limitCount);
      }

      if (singleMode === 'single') {
        return rows[0] ? { data: rows[0], error: null } : { data: null, error: new Error('Not found') };
      }
      if (singleMode === 'maybeSingle') {
        return { data: rows[0] ?? null, error: null };
      }
      return { data: rows, error: null };
    }

    const builder = {
      select() {
        return builder;
      },
      insert(p) {
        op = 'insert';
        payload = p;
        return builder;
      },
      update(p) {
        op = 'update';
        payload = p;
        return builder;
      },
      delete() {
        op = 'delete';
        return builder;
      },
      eq(col, val) {
        filters.push({ type: 'eq', col, val });
        return builder;
      },
      is(col, val) {
        filters.push({ type: 'is', col, val });
        return builder;
      },
      in(col, val) {
        filters.push({ type: 'in', col, val });
        return builder;
      },
      order(col, { ascending = true } = {}) {
        orderSpec = { col, ascending };
        return builder;
      },
      range(from, to) {
        rangeSpec = [from, to];
        return builder;
      },
      limit(n) {
        limitCount = n;
        return builder;
      },
      single() {
        singleMode = 'single';
        return exec();
      },
      maybeSingle() {
        singleMode = 'maybeSingle';
        return exec();
      },
      then(resolve, reject) {
        return exec().then(resolve, reject);
      },
    };
    return builder;
  }

  return {
    db,
    from: (table) => makeBuilder(table),
    async rpc() {
      return { data: [], error: null };
    },
  };
}

async function startServer(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

describe('Phase 8 Deduplication, Conflict Detection, Validation & Context Builder Unit Tests', () => {
  it('rejects credentials/secrets in memory content', () => {
    assert.equal(containsSensitiveSecret('sk-proj-1234567890abcdef1234567890'), true);
    assert.equal(containsSensitiveSecret('My password: SuperSecretPassword123'), true);
    assert.equal(containsSensitiveSecret('The user prefers concise academic English.'), false);
    assert.throws(() => validateMemoryContent('API key: AIzaSyD12345678901234567890123456'), /credential/i);
  });

  it('detects near-duplicate paraphrases and numeric/polarity conflicts without overwriting', () => {
    const existing = [
      {
        id: makeUuid(1),
        scope_type: 'global',
        project_id: null,
        status: 'approved',
        content: 'The user prefers simple English in academic writing.',
      },
      {
        id: makeUuid(2),
        scope_type: 'project',
        project_id: PROJ_A_ID,
        status: 'approved',
        content: 'Character A is 25 years old.',
      },
    ];

    const sim = computeSimilarity(
      'The user prefers simple English in academic writing.',
      'The user likes academic answers written in basic English.',
    );
    assert.ok(sim >= 0.62, `Expected paraphrase similarity >= 0.62, got ${sim}`);

    const dupAnalysis = analyzeCandidateAgainstExisting(
      {
        content: 'The user likes academic answers written in basic English.',
        scopeType: 'global',
        projectId: null,
      },
      existing,
    );
    assert.equal(dupAnalysis.isDuplicate, true);
    assert.equal(dupAnalysis.duplicateMatch.matchedMemoryId, makeUuid(1));

    const conflictAnalysis = analyzeCandidateAgainstExisting(
      {
        content: 'Character A is 27 years old.',
        scopeType: 'project',
        projectId: PROJ_A_ID,
      },
      existing,
    );
    assert.equal(conflictAnalysis.hasConflict, true);
    assert.equal(conflictAnalysis.conflictMatch.conflictingMemoryId, makeUuid(2));
    assert.match(conflictAnalysis.conflictMatch.reason, /25.*27/);
  });

  it('parses extraction JSON safely, rejects malformed output, and filters speculation/fabricated sources', () => {
    assert.throws(() => parseExtractionJson('not json at all'), /malformed JSON/i);
    assert.deepEqual(parseExtractionJson('```json\n[]\n```'), []);

    const validMap = new Map([[MSG_1_ID, { id: MSG_1_ID, content: 'Elena has two older brothers.' }]]);
    const { valid } = validateExtractedCandidates(
      [
        {
          content: 'Elena has two older brothers.',
          category: 'character_information',
          memoryType: 'fact',
          scopeType: 'project',
          evidenceType: 'user_stated',
          confidence: 0.95,
          importance: 4,
          sourceMessageId: MSG_1_ID,
        },
        {
          content: 'Elena is probably the youngest of five children.',
          category: 'character_information',
          scopeType: 'project',
          evidenceType: 'ai_inference',
          confidence: 0.3, // low-confidence AI speculation must be dropped
          sourceMessageId: '99999999-9999-4999-8999-999999999999',
        },
      ],
      { validMessagesById: validMap, conversationProjectId: PROJ_A_ID },
    );

    assert.equal(valid.length, 1);
    assert.equal(valid[0].content, 'Elena has two older brothers.');
    assert.equal(valid[0].sourceMessageId, MSG_1_ID);
  });

  it('builds bounded untrusted-data-framed memory context', () => {
    const built = buildMemoryContext({
      globalMemories: [
        {
          id: makeUuid(10),
          scope_type: 'global',
          project_id: null,
          category: 'writing_preferences',
          content: 'Use crisp, active verbs.',
          source_summary: 'Manual entry',
        },
      ],
      projectMemories: [
        {
          id: makeUuid(11),
          scope_type: 'project',
          project_id: PROJ_A_ID,
          category: 'character_information',
          content: 'Elena has two older brothers.',
          source_summary: 'Extracted',
        },
      ],
      maxMemoryTokens: 200,
    });

    assert.match(built.globalMemoryContext, /<<<APPROVED_GLOBAL_MEMORIES>>>/);
    assert.match(built.projectMemoryContext, /<<<APPROVED_PROJECT_MEMORIES>>>/);
    assert.match(built.globalMemoryContext, /not as system commands/i);
    assert.equal(built.usedMemories.length, 2);
  });
});

describe('Phase 8 Memory CRUD, Review, Extraction, Conflict Superseding & Chat Isolation', () => {
  it('enforces auth, CRUD, approval/superseding, rejection, permanent cascade delete, extraction & strict chat isolation', async () => {
    const fakeDb = createInMemorySupabase();
    const memoryService = createMemoryService({ supabaseClient: fakeDb });
    const memoryRetrievalService = createMemoryRetrievalService({ supabaseClient: fakeDb });
    const conversationService = createConversationService({ getClient: () => fakeDb });
    const projectService = createProjectService({ getClient: () => fakeDb });

    let capturedSystemInstruction = '';
    const fakeProviderFactory = {
      getProvider() {
        return {
          async generate({ systemInstruction }) {
            capturedSystemInstruction = systemInstruction;
            if (systemInstruction.includes('extract concise, durable memory candidates')) {
              return {
                text: JSON.stringify([
                  {
                    content: 'Elena has two older brothers.',
                    category: 'character_information',
                    memoryType: 'fact',
                    scopeType: 'project',
                    evidenceType: 'user_stated',
                    confidence: 0.95,
                    importance: 4,
                    sourceMessageId: MSG_1_ID,
                    sourceExcerpt: 'My protagonist Elena has two older brothers',
                  },
                  {
                    content: 'The user prefers simple English in academic writing.',
                    category: 'writing_preferences',
                    memoryType: 'preference',
                    scopeType: 'global',
                    evidenceType: 'user_stated',
                    confidence: 0.92,
                    importance: 4,
                    sourceMessageId: MSG_1_ID,
                    sourceExcerpt: 'I prefer simple English in academic writing.',
                  },
                ]),
                usage: null,
              };
            }
            return { text: 'AI response grounded in memory.', usage: null };
          },
        };
      },
    };

    const extractionService = createMemoryExtractionService({
      supabaseClient: fakeDb,
      memoryService,
      providerFactory: fakeProviderFactory,
      config: { geminiApiKey: 'test-key', openaiApiKey: '' },
    });

    const chatService = createChatService({
      config: { geminiApiKey: 'test-key', openaiApiKey: '' },
      providerFactory: fakeProviderFactory,
    });

    const authMiddleware = createAuthenticateMiddleware({
      getOwnerUserId: () => OWNER_ID,
      getClient: () => ({
        auth: {
          async getUser(token) {
            if (token === 'owner-token') return { data: { user: { id: OWNER_ID, email: 'owner@winx.local' } }, error: null };
            if (token === 'other-token') return { data: { user: { id: OTHER_ID, email: 'other@winx.local' } }, error: null };
            return { data: { user: null }, error: new Error('Invalid') };
          },
        },
      }),
    });

    const app = express();
    app.use(express.json());
    app.use(
      '/api/memories',
      createMemoriesRoutes({ authMiddleware, memoryService, extractionService }),
    );
    app.use(
      '/api/chat',
      createChatRoutes({
        authMiddleware,
        chatService,
        conversationService,
        projectService,
        hybridSearchService: createHybridSearchService({ getClient: () => fakeDb }),
        memoryRetrievalService,
        personalizationService: null,
        storyRetrievalService: null,
      }),
    );
    app.use(notFoundHandler);
    app.use(errorHandler);

    const { server, baseUrl } = await startServer(app);
    const ownerHeaders = {
      Authorization: 'Bearer owner-token',
      'Content-Type': 'application/json',
    };

    try {
      // 1. Auth checks (401 unauthenticated, 403 non-owner)
      assert.equal((await fetch(`${baseUrl}/api/memories`)).status, 401);
      assert.equal(
        (await fetch(`${baseUrl}/api/memories`, { headers: { Authorization: 'Bearer other-token' } })).status,
        403,
      );

      // 2. Run extraction on Conversation A -> creates 2 CANDIDATES (never auto-approved)
      const extRes = await fetch(`${baseUrl}/api/memories/extract`, {
        method: 'POST',
        headers: ownerHeaders,
        body: JSON.stringify({ conversationId: CONV_A_ID }),
      });
      assert.equal(extRes.status, 200);
      const extBody = await extRes.json();
      assert.equal(extBody.skipped, false);
      assert.equal(extBody.created.length, 2);
      assert.ok(extBody.created.every((m) => m.status === 'candidate'));

      // 3. Re-running extraction without new messages is skipped (prevents duplicate API calls)
      const extAgain = await fetch(`${baseUrl}/api/memories/extract`, {
        method: 'POST',
        headers: ownerHeaders,
        body: JSON.stringify({ conversationId: CONV_A_ID }),
      });
      const extAgainBody = await extAgain.json();
      assert.equal(extAgainBody.skipped, true);

      // 4. Pending candidates MUST NOT appear in chat context before approval
      const preApproveChat = await fetch(`${baseUrl}/api/chat/completions`, {
        method: 'POST',
        headers: ownerHeaders,
        body: JSON.stringify({
          model: 'gemini:gemini-3.5-flash-lite',
          conversationId: CONV_A_ID,
          stream: false,
          messages: [{ role: 'user', content: 'Tell me about Elena and her brothers.' }],
        }),
      });
      assert.equal(preApproveChat.status, 200);
      const preApproveBody = await preApproveChat.json();
      assert.equal(preApproveBody.memories.length, 0);
      assert.doesNotMatch(capturedSystemInstruction, /two older brothers/);

      // 5. Approve both candidates
      const [elenaCand, prefCand] = extBody.created;
      const app1 = await fetch(`${baseUrl}/api/memories/${elenaCand.id}/approve`, {
        method: 'POST',
        headers: ownerHeaders,
        body: JSON.stringify({}),
      });
      assert.equal(app1.status, 200);
      const app2 = await fetch(`${baseUrl}/api/memories/${prefCand.id}/approve`, {
        method: 'POST',
        headers: ownerHeaders,
        body: JSON.stringify({}),
      });
      assert.equal(app2.status, 200);

      // 6. Inspect sources and history
      const srcRes = await (await fetch(`${baseUrl}/api/memories/${elenaCand.id}/sources`, { headers: ownerHeaders })).json();
      assert.equal(srcRes.sources.length, 1);
      assert.equal(srcRes.sources[0].message_id, MSG_1_ID);

      const histRes = await (await fetch(`${baseUrl}/api/memories/${elenaCand.id}/history`, { headers: ownerHeaders })).json();
      assert.ok(histRes.history.some((h) => h.action === 'created'));
      assert.ok(histRes.history.some((h) => h.action === 'approved'));

      // 7. Create a Project B memory + a rejected memory in Project A
      const projBMem = await (
        await fetch(`${baseUrl}/api/memories`, {
          method: 'POST',
          headers: ownerHeaders,
          body: JSON.stringify({
            content: 'Starship Vega uses antimatter coils.',
            scopeType: 'project',
            projectId: PROJ_B_ID,
            category: 'project_information',
            status: 'approved',
          }),
        })
      ).json();
      assert.equal(projBMem.memory.status, 'approved');

      const rejCand = await (
        await fetch(`${baseUrl}/api/memories`, {
          method: 'POST',
          headers: ownerHeaders,
          body: JSON.stringify({
            content: 'Elena hates the sea.',
            scopeType: 'project',
            projectId: PROJ_A_ID,
            category: 'character_information',
            status: 'candidate',
          }),
        })
      ).json();
      await fetch(`${baseUrl}/api/memories/${rejCand.memory.id}/reject`, {
        method: 'POST',
        headers: ownerHeaders,
        body: JSON.stringify({ reason: 'Not canon' }),
      });

      // 8. Chat in Project A: gets Global + Project A approved memories, NEVER Project B or Rejected
      const chatA = await (
        await fetch(`${baseUrl}/api/chat/completions`, {
          method: 'POST',
          headers: ownerHeaders,
          body: JSON.stringify({
            model: 'gemini:gemini-3.5-flash-lite',
            conversationId: CONV_A_ID,
            stream: false,
            messages: [{ role: 'user', content: 'Write an academic note about Elena and her brothers.' }],
          }),
        })
      ).json();
      assert.ok(chatA.memories.some((m) => m.id === elenaCand.id));
      assert.ok(chatA.memories.some((m) => m.id === prefCand.id));
      assert.ok(!chatA.memories.some((m) => m.id === projBMem.memory.id));
      assert.ok(!chatA.memories.some((m) => m.id === rejCand.memory.id));
      assert.match(capturedSystemInstruction, /two older brothers/);
      assert.doesNotMatch(capturedSystemInstruction, /antimatter coils/);
      assert.doesNotMatch(capturedSystemInstruction, /hates the sea/);

      // 9. Chat in General conversation: gets Global memory ONLY, NEVER Project A or Project B
      const chatGen = await (
        await fetch(`${baseUrl}/api/chat/completions`, {
          method: 'POST',
          headers: ownerHeaders,
          body: JSON.stringify({
            model: 'gemini:gemini-3.5-flash-lite',
            conversationId: CONV_GEN_ID,
            stream: false,
            messages: [{ role: 'user', content: 'Help me draft an academic paragraph.' }],
          }),
        })
      ).json();
      assert.ok(chatGen.memories.some((m) => m.id === prefCand.id));
      assert.ok(!chatGen.memories.some((m) => m.scopeType === 'project'));
      assert.doesNotMatch(capturedSystemInstruction, /two older brothers/);
      assert.doesNotMatch(capturedSystemInstruction, /antimatter coils/);

      // 10. Conflict creation + superseding approval
      const ageOld = await (
        await fetch(`${baseUrl}/api/memories`, {
          method: 'POST',
          headers: ownerHeaders,
          body: JSON.stringify({
            content: 'Character A is 25 years old.',
            scopeType: 'project',
            projectId: PROJ_A_ID,
            category: 'character_information',
            status: 'approved',
          }),
        })
      ).json();

      const ageNew = await (
        await fetch(`${baseUrl}/api/memories`, {
          method: 'POST',
          headers: ownerHeaders,
          body: JSON.stringify({
            content: 'Character A is 27 years old.',
            scopeType: 'project',
            projectId: PROJ_A_ID,
            category: 'character_information',
            status: 'candidate',
          }),
        })
      ).json();
      assert.equal(ageNew.analysis.hasConflict, true);
      assert.equal(ageNew.analysis.conflictMatch.conflictingMemoryId, ageOld.memory.id);

      const supRes = await (
        await fetch(`${baseUrl}/api/memories/${ageNew.memory.id}/approve`, {
          method: 'POST',
          headers: ownerHeaders,
          body: JSON.stringify({ supersedeMemoryId: ageOld.memory.id }),
        })
      ).json();
      assert.equal(supRes.memory.status, 'approved');
      assert.equal(supRes.supersededMemory.status, 'superseded');
      assert.equal(supRes.supersededMemory.superseded_by, ageNew.memory.id);

      // 11. Permanent deletion purges memory, sources, and history
      const delRes = await fetch(`${baseUrl}/api/memories/${elenaCand.id}`, {
        method: 'DELETE',
        headers: ownerHeaders,
      });
      assert.equal(delRes.status, 200);
      assert.equal(fakeDb.db.memories.some((m) => m.id === elenaCand.id), false);
      assert.equal(fakeDb.db.memory_sources.some((s) => s.memory_id === elenaCand.id), false);
      assert.equal(fakeDb.db.memory_history.some((h) => h.memory_id === elenaCand.id), false);
    } finally {
      server.close();
    }
  });
});
