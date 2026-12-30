import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {
  formatContentExport,
  formatConversationExport,
  markdownToPlainText,
  sanitizeExportFilename,
} from '../src/services/writing/exportService.js';
import { createWritingToolsService } from '../src/services/writing/writingToolsService.js';
import { createWritingRoutes } from '../src/routes/writing.routes.js';
import { createConversationsRoutes } from '../src/routes/conversations.routes.js';
import { createChatRoutes } from '../src/routes/chat.routes.js';
import { createConversationService } from '../src/services/conversations/conversationService.js';
import { createProjectService } from '../src/services/projects/projectService.js';
import { createChapterService } from '../src/services/documents/chapterService.js';
import { createChatService } from '../src/services/chat/chatService.js';
import { createAuthenticateMiddleware } from '../src/middleware/authenticate.js';
import { errorHandler, notFoundHandler } from '../src/middleware/errorHandler.js';

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';
const PROJ_A_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CONV_1_ID = 'c1111111-1111-4111-8111-111111111111';
const CONV_2_ID = 'c2222222-2222-4222-8222-222222222222';
const CHAP_1_ID = 'a1111111-1111-4111-8111-111111111111';
const MSG_1_ID = 'd1111111-1111-4111-8111-111111111111';
const MSG_2_ID = 'd2222222-2222-4222-8222-222222222222';
const MSG_3_ID = 'd3333333-3333-4333-8333-333333333333';
const MSG_4_ID = 'd4444444-4444-4444-8444-444444444444';
const MSG_5_ID = 'd5555555-5555-4555-8555-555555555555';
const MSG_6_ID = 'd6666666-6666-4666-8666-666666666666';
const OTHER_CONV_MSG_ID = 'd9999999-9999-4999-8999-999999999999';

function makeUuid(n) {
  return `66666666-6666-4666-8666-${String(n).padStart(12, '0')}`;
}

function createInMemorySupabase() {
  let seq = 1;
  const now = new Date().toISOString();
  const db = {
    projects: [
      {
        id: PROJ_A_ID,
        user_id: OWNER_ID,
        name: 'Dragon Novel',
        instructions: 'Write in warm fairytale prose.',
        instructions_enabled: true,
        archived_at: null,
        created_at: now,
        updated_at: now,
      },
    ],
    conversations: [
      {
        id: CONV_1_ID,
        user_id: OWNER_ID,
        project_id: PROJ_A_ID,
        title: 'Dragon Story',
        title_is_custom: true,
        archived_at: null,
        metadata: {},
        created_at: now,
        updated_at: now,
        last_message_at: now,
      },
      {
        id: CONV_2_ID,
        user_id: OWNER_ID,
        project_id: null,
        title: 'Unrelated Chat',
        title_is_custom: true,
        archived_at: null,
        metadata: {},
        created_at: now,
        updated_at: now,
        last_message_at: now,
      },
    ],
    messages: [
      { id: MSG_1_ID, conversation_id: CONV_1_ID, user_id: OWNER_ID, role: 'user', content: 'Hello.', status: 'completed', created_at: '2026-12-30T10:00:01Z', updated_at: '2026-12-30T10:00:01Z', metadata: {} },
      { id: MSG_2_ID, conversation_id: CONV_1_ID, user_id: OWNER_ID, role: 'assistant', content: 'Hi! How can I help?', status: 'completed', created_at: '2026-12-30T10:00:02Z', updated_at: '2026-12-30T10:00:02Z', metadata: {} },
      { id: MSG_3_ID, conversation_id: CONV_1_ID, user_id: OWNER_ID, role: 'user', content: 'Write a story about a dragon.', status: 'completed', created_at: '2026-12-30T10:00:03Z', updated_at: '2026-12-30T10:00:03Z', metadata: {} },
      { id: MSG_4_ID, conversation_id: CONV_1_ID, user_id: OWNER_ID, role: 'assistant', content: 'Here is a story about a dragon...', status: 'completed', created_at: '2026-12-30T10:00:04Z', updated_at: '2026-12-30T10:00:04Z', metadata: {} },
      { id: MSG_5_ID, conversation_id: CONV_1_ID, user_id: OWNER_ID, role: 'user', content: 'Make the dragon evil.', status: 'completed', created_at: '2026-12-30T10:00:05Z', updated_at: '2026-12-30T10:00:05Z', metadata: {} },
      { id: MSG_6_ID, conversation_id: CONV_1_ID, user_id: OWNER_ID, role: 'assistant', content: 'The dragon becomes evil...', status: 'completed', created_at: '2026-12-30T10:00:06Z', updated_at: '2026-12-30T10:00:06Z', metadata: {} },
      { id: OTHER_CONV_MSG_ID, conversation_id: CONV_2_ID, user_id: OWNER_ID, role: 'user', content: 'Keep this unrelated message safe.', status: 'completed', created_at: '2026-12-30T10:00:10Z', updated_at: '2026-12-30T10:00:10Z', metadata: {} },
    ],
    chapters: [
      {
        id: CHAP_1_ID,
        user_id: OWNER_ID,
        project_id: PROJ_A_ID,
        title: 'The Friendly Dragon',
        chapter_number: 1,
        content: '## Opening\n\nThe **dragon** smiled warmly at the village.',
        word_count: 8,
        status: 'draft',
        sort_order: 0,
        created_at: now,
        updated_at: now,
        metadata: {},
      },
    ],
    message_feedback: [],
    content_versions: [],
  };

  function makeBuilder(table) {
    let op = 'select';
    let payload = null;
    const filters = [];
    const orders = [];
    let limitCount = null;
    let rangeSpec = null;
    let singleMode = null;

    function applyFilters(rows) {
      return rows.filter((row) =>
        filters.every((f) => {
          if (f.type === 'eq') return row[f.col] === f.val;
          if (f.type === 'in') return f.val.includes(row[f.col]);
          return true;
        }),
      );
    }

    async function exec() {
      const store = db[table];
      if (!store) return { data: null, error: new Error(`Unknown table ${table}`) };

      if (op === 'insert') {
        const rows = (Array.isArray(payload) ? payload : [payload]).map((item) => ({
          id: item.id || makeUuid(seq++),
          created_at: item.created_at || new Date().toISOString(),
          updated_at: item.updated_at || new Date().toISOString(),
          ...item,
        }));
        store.push(...rows);
        return { data: singleMode ? rows[0] : rows, error: null };
      }
      if (op === 'update') {
        const matched = applyFilters(store);
        matched.forEach((r) => Object.assign(r, payload));
        return { data: singleMode ? matched[0] ?? null : matched, error: null };
      }
      if (op === 'delete') {
        const toDel = new Set(applyFilters(store));
        db[table] = store.filter((r) => !toDel.has(r));
        return { data: singleMode ? [...toDel][0] ?? null : [...toDel], error: null };
      }

      let rows = [...applyFilters(store)];
      if (orders.length > 0) {
        rows.sort((a, b) => {
          for (const { col, ascending } of orders) {
            const av = a[col] ?? '';
            const bv = b[col] ?? '';
            if (av !== bv) return ascending ? (av > bv ? 1 : -1) : av < bv ? 1 : -1;
          }
          return 0;
        });
      }
      const totalCount = rows.length;
      if (rangeSpec) rows = rows.slice(rangeSpec[0], rangeSpec[1] + 1);
      else if (limitCount !== null) rows = rows.slice(0, limitCount);

      if (singleMode === 'single') {
        return rows[0] ? { data: rows[0], error: null } : { data: null, error: new Error('Not found') };
      }
      if (singleMode === 'maybeSingle') {
        return { data: rows[0] ?? null, error: null };
      }
      return { data: rows, error: null, count: totalCount };
    }

    const builder = {
      select() { return builder; },
      insert(p) { op = 'insert'; payload = p; return builder; },
      update(p) { op = 'update'; payload = p; return builder; },
      delete() { op = 'delete'; return builder; },
      eq(col, val) { filters.push({ type: 'eq', col, val }); return builder; },
      in(col, val) { filters.push({ type: 'in', col, val }); return builder; },
      order(col, { ascending = true } = {}) { orders.push({ col, ascending }); return builder; },
      range(from, to) { rangeSpec = [from, to]; return builder; },
      limit(n) { limitCount = n; return builder; },
      single() { singleMode = 'single'; return exec(); },
      maybeSingle() { singleMode = 'maybeSingle'; return exec(); },
      then(resolve, reject) { return exec().then(resolve, reject); },
    };
    return builder;
  }

  return { db, from: (t) => makeBuilder(t) };
}

async function startServer(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

describe('Phase 11 Export Formatting & Safe Filename Unit Tests', () => {
  it('sanitizes filenames safely and exports Markdown & Plain Text without internal IDs', () => {
    assert.equal(sanitizeExportFilename('../Evil / Title?*', 'md'), 'evil-title.md');
    assert.equal(
      markdownToPlainText('# Heading\n\n**Bold** and *italic* with [link](https://example.com)'),
      'Heading\n\nBold and italic with link (https://example.com)',
    );

    const md = formatConversationExport({
      conversation: { id: CONV_1_ID, title: 'Dragon Story' },
      messages: [
        { role: 'user', content: 'Hello **world**', status: 'completed' },
        { role: 'assistant', content: 'Hi there!', status: 'completed' },
      ],
      format: 'md',
    });
    assert.equal(md.filename, 'dragon-story.md');
    assert.match(md.content, /^# Dragon Story/);
    assert.match(md.content, /\*\*world\*\*/);
    assert.doesNotMatch(md.content, new RegExp(CONV_1_ID));

    const txt = formatContentExport({
      title: 'Chapter 1',
      content: '## Opening\n\nA **bold** start.',
      format: 'txt',
    });
    assert.equal(txt.filename, 'chapter-1.txt');
    assert.match(txt.content, /A bold start\./);
  });
});

describe('Phase 11 Message Editing, Truncation, Continue, Feedback, Writing Tools, Versions & Export', () => {
  it('edits earlier message with truncation, preserves unrelated chats, supports feedback, writing tools, versions & export', async () => {
    const fakeDb = createInMemorySupabase();
    const conversationService = createConversationService({ getClient: () => fakeDb });
    const projectService = createProjectService({ getClient: () => fakeDb });
    const chapterService = createChapterService({ getClient: () => fakeDb });

    let capturedMessages = [];
    let capturedSystem = '';
    const fakeProviderFactory = {
      getProvider() {
        return {
          async generate({ messages, systemInstruction }) {
            capturedMessages = messages;
            capturedSystem = systemInstruction;
            if (systemInstruction.includes('Perform the requested writing operation')) {
              return { text: 'The gentle dragon beamed warmly at the village.', usage: null };
            }
            return { text: 'A friendly dragon appeared!', usage: null };
          },
        };
      },
    };

    const writingService = createWritingToolsService({
      getClient: () => fakeDb,
      providerFactory: fakeProviderFactory,
      projectService,
      personalizationService: null,
      memoryRetrievalService: null,
      storyRetrievalService: null,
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
    app.use('/api/conversations', createConversationsRoutes({ authMiddleware, conversationService, projectService }));
    app.use(
      '/api/chat',
      createChatRoutes({
        authMiddleware,
        chatService,
        conversationService,
        projectService,
        hybridSearchService: null,
        memoryRetrievalService: null,
        personalizationService: null,
        storyRetrievalService: null,
      }),
    );
    app.use('/api', createWritingRoutes({ authMiddleware, writingService, chapterService }));
    app.use(notFoundHandler);
    app.use(errorHandler);

    const { server, baseUrl } = await startServer(app);
    const ownerHeaders = { Authorization: 'Bearer owner-token', 'Content-Type': 'application/json' };

    try {
      // 1. Auth enforcement
      assert.equal((await fetch(`${baseUrl}/api/conversations/${CONV_1_ID}/export?format=md`)).status, 401);
      assert.equal(
        (await fetch(`${baseUrl}/api/writing/transform`, { method: 'POST', headers: { Authorization: 'Bearer other-token', 'Content-Type': 'application/json' }, body: '{}' })).status,
        403,
      );

      // 2. ChatGPT-style edit of EARLIER user message (MSG_3_ID):
      //    Removes MSG_4_ID, MSG_5_ID, MSG_6_ID while keeping MSG_1_ID, MSG_2_ID & OTHER_CONV_MSG_ID!
      const editRes = await (
        await fetch(`${baseUrl}/api/conversations/${CONV_1_ID}/messages/${MSG_3_ID}`, {
          method: 'PATCH',
          headers: ownerHeaders,
          body: JSON.stringify({ content: 'Write a story about a friendly dragon.' }),
        })
      ).json();
      assert.equal(editRes.message.content, 'Write a story about a friendly dragon.');
      assert.deepEqual(editRes.deletedMessageIds, [MSG_4_ID, MSG_5_ID, MSG_6_ID]);
      assert.equal(editRes.remainingMessages.length, 3);
      // Unrelated conversation must remain completely untouched
      assert.ok(fakeDb.db.messages.some((m) => m.id === OTHER_CONV_MSG_ID));

      // 3. Generate new response using the edited history (no evil dragon turns in context!)
      const chatRes = await (
        await fetch(`${baseUrl}/api/chat/completions`, {
          method: 'POST',
          headers: ownerHeaders,
          body: JSON.stringify({
            model: 'gemini:gemini-3.5-flash-lite',
            conversationId: CONV_1_ID,
            retry: true,
            stream: false,
            messages: editRes.remainingMessages.map((m) => ({ role: m.role, content: m.content })),
          }),
        })
      ).json();
      assert.equal(chatRes.message.content, 'A friendly dragon appeared!');
      assert.ok(!capturedMessages.some((m) => m.content.includes('evil')));

      // 4. Continue generating appends directly to the existing assistant message
      const assistantId = chatRes.assistantMessageId;
      const contRes = await (
        await fetch(`${baseUrl}/api/chat/completions`, {
          method: 'POST',
          headers: ownerHeaders,
          body: JSON.stringify({
            model: 'gemini:gemini-3.5-flash-lite',
            conversationId: CONV_1_ID,
            retry: true,
            continueMessageId: assistantId,
            stream: false,
            messages: [
              ...editRes.remainingMessages.map((m) => ({ role: m.role, content: m.content })),
              { role: 'assistant', content: 'A friendly dragon appeared!' },
              { role: 'user', content: 'Continue directly from where your previous response ended.' },
            ],
          }),
        })
      ).json();
      assert.equal(contRes.assistantMessageId, assistantId);
      const updatedAssistant = fakeDb.db.messages.find((m) => m.id === assistantId);
      assert.match(updatedAssistant.content, /A friendly dragon appeared!A friendly dragon appeared!/);

      // 5. Feedback: positive -> negative update prevents duplicates
      await fetch(`${baseUrl}/api/conversations/${CONV_1_ID}/messages/${assistantId}/feedback`, {
        method: 'POST',
        headers: ownerHeaders,
        body: JSON.stringify({ rating: 'positive' }),
      });
      await fetch(`${baseUrl}/api/conversations/${CONV_1_ID}/messages/${assistantId}/feedback`, {
        method: 'POST',
        headers: ownerHeaders,
        body: JSON.stringify({ rating: 'negative', reason: 'Too short' }),
      });
      assert.equal(fakeDb.db.message_feedback.length, 1);
      assert.equal(fakeDb.db.message_feedback[0].rating, 'negative');
      assert.equal(fakeDb.db.message_feedback[0].reason, 'Too short');

      // 6. Writing tools respect project instructions & never mutate the chapter directly
      const toolRes = await (
        await fetch(`${baseUrl}/api/writing/transform`, {
          method: 'POST',
          headers: ownerHeaders,
          body: JSON.stringify({
            operation: 'rewrite',
            selectedText: 'The dragon smiled warmly at the village.',
            projectId: PROJ_A_ID,
          }),
        })
      ).json();
      assert.equal(toolRes.resultText, 'The gentle dragon beamed warmly at the village.');
      assert.match(capturedSystem, /warm fairytale prose/);
      assert.match(fakeDb.db.chapters[0].content, /The \*\*dragon\*\* smiled warmly/);

      // 7. Chapter version snapshot + safe restore (auto-saves current state BEFORE restoring)
      const snap = (
        await (
          await fetch(`${baseUrl}/api/chapters/${CHAP_1_ID}/versions`, {
            method: 'POST',
            headers: ownerHeaders,
            body: JSON.stringify({ versionNote: 'Initial draft' }),
          })
        ).json()
      ).version;
      fakeDb.db.chapters[0].content = 'Accidentally overwritten draft.';
      const restored = await (
        await fetch(`${baseUrl}/api/chapters/${CHAP_1_ID}/versions/${snap.id}/restore`, {
          method: 'POST',
          headers: ownerHeaders,
        })
      ).json();
      assert.match(restored.chapter.content, /The \*\*dragon\*\* smiled warmly/);
      // Verify current version was auto-saved before restoring!
      assert.equal(fakeDb.db.content_versions.length, 2);
      assert.equal(fakeDb.db.content_versions[1].content, 'Accidentally overwritten draft.');

      // 8. Export conversation & chapter (.md and .txt)
      const convExport = await fetch(`${baseUrl}/api/conversations/${CONV_1_ID}/export?format=md`, {
        headers: ownerHeaders,
      });
      assert.equal(convExport.status, 200);
      const convMd = await convExport.text();
      assert.match(convMd, /# Dragon Story/);
      assert.match(convMd, /friendly dragon/);

      const chapExport = await fetch(`${baseUrl}/api/chapters/${CHAP_1_ID}/export?format=txt`, {
        headers: ownerHeaders,
      });
      assert.equal(chapExport.status, 200);
      const chapTxt = await chapExport.text();
      assert.match(chapTxt, /The dragon smiled warmly/);
    } finally {
      server.close();
    }
  });
});
