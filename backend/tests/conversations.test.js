import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import express from 'express';
import { createAuthenticateMiddleware } from '../src/middleware/authenticate.js';
import {
  createConversationService,
  generateTitleFromMessage,
} from '../src/services/conversations/conversationService.js';
import { createConversationsRoutes } from '../src/routes/conversations.routes.js';
import { createChatRoutes } from '../src/routes/chat.routes.js';
import { createProviderFactory } from '../src/services/ai/providerFactory.js';
import { createChatService } from '../src/services/chat/chatService.js';
import { errorHandler, notFoundHandler } from '../src/middleware/errorHandler.js';

const OWNER_UUID = '11111111-1111-4111-8111-111111111111';
const OTHER_UUID = '22222222-2222-4222-8222-222222222222';
const FOREIGN_CONV_UUID = '99999999-9999-4999-8999-999999999999';

// Lightweight in-memory Supabase table emulator supporting the exact query methods
// used by conversationService.js (select, insert, update, delete, eq, is, not, in, ilike, order, range, limit, single, maybeSingle).
function createInMemorySupabase() {
  const db = {
    conversations: [],
    messages: [],
  };
  let tick = 1_700_000_000_000;
  const nextIso = () => new Date((tick += 1000)).toISOString();

  function applyFilters(rows, filters) {
    return rows.filter((row) =>
      filters.every((f) => {
        if (f.type === 'eq') return row[f.col] === f.val;
        if (f.type === 'is') return row[f.col] === f.val;
        if (f.type === 'not-null') return row[f.col] !== null && row[f.col] !== undefined;
        if (f.type === 'in') return f.val.includes(row[f.col]);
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
      not(col, op, val) {
        if (op === 'is' && val === null) state.filters.push({ type: 'not-null', col });
        return builder;
      },
      in(col, val) {
        state.filters.push({ type: 'in', col, val });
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
        const now = nextIso();
        const row = {
          id: crypto.randomUUID(),
          created_at: now,
          updated_at: now,
          ...(table === 'conversations'
            ? { title_is_custom: false, archived_at: null, last_message_at: now, metadata: {} }
            : { model: null, status: 'completed', client_message_id: null, metadata: {} }),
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
        const data = state.wantMaybeSingle ? (updated[0] ?? null) : state.wantSingle ? updated[0] : updated;
        return { data, error: null };
      }

      if (state.op === 'delete') {
        const deletedIds = new Set(matched.map((r) => r.id));
        db[table] = db[table].filter((r) => !deletedIds.has(r.id));
        // Emulate ON DELETE CASCADE from conversations -> messages
        if (table === 'conversations') {
          db.messages = db.messages.filter((m) => !deletedIds.has(m.conversation_id));
        }
        const deleted = matched.map((r) => ({ ...r }));
        const data = state.wantMaybeSingle ? (deleted[0] ?? null) : deleted;
        return { data, error: null };
      }

      // SELECT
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
    from(table) {
      return makeBuilder(table);
    },
  };
}

describe('Phase 4 Conversation Management, History, Search, Security & Persistent Chat (mocked DB & AI)', () => {
  let server;
  let baseUrl;
  let fakeDb;
  let streamMode = 'normal'; // normal | error | slow-abort

  before(async () => {
    fakeDb = createInMemorySupabase();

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

    const conversationService = createConversationService({
      getClient: () => fakeDb,
    });

    const mockConfig = { openaiApiKey: 'mock-key', geminiApiKey: '', aiRequestTimeoutMs: 10_000 };
    const mockAdapter = {
      id: 'openai',
      name: 'OpenAI',
      async generate() {
        return { text: 'Saved non-stream answer', usage: { totalTokens: 9 } };
      },
      async stream({ signal, onDelta }) {
        if (streamMode === 'error') {
          throw { status: 429, message: 'rate limit exceeded' };
        }
        if (streamMode === 'slow-abort') {
          onDelta('Partial answer');
          await new Promise((resolve) => {
            const t = setTimeout(resolve, 400);
            signal?.addEventListener('abort', () => {
              clearTimeout(t);
              resolve();
            }, { once: true });
          });
          if (!signal?.aborted) onDelta(' finished');
          return { text: 'Partial answer', usage: null };
        }
        onDelta('Persistent ');
        onDelta('reply.');
        return { text: 'Persistent reply.', usage: { totalTokens: 11 } };
      },
    };

    const providerFactory = createProviderFactory({
      config: mockConfig,
      adapterOverrides: { openai: mockAdapter },
    });
    const chatService = createChatService({ config: mockConfig, providerFactory });

    const app = express();
    app.use(express.json());
    app.use('/api/conversations', createConversationsRoutes({ authMiddleware, conversationService }));
    app.use('/api/chat', createChatRoutes({ authMiddleware, chatService, conversationService, projectService: null, hybridSearchService: null, memoryRetrievalService: null, personalizationService: null, storyRetrievalService: null }));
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
    fakeDb.db.conversations.length = 0;
    fakeDb.db.messages.length = 0;
    streamMode = 'normal';
    // Seed one foreign-owned conversation to verify strict isolation
    fakeDb.db.conversations.push({
      id: FOREIGN_CONV_UUID,
      user_id: OTHER_UUID,
      title: 'Private Foreign Manuscript',
      title_is_custom: true,
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
      last_message_at: '2026-01-01T00:00:00.000Z',
      archived_at: null,
      metadata: {},
    });
  });

  after(() => {
    server.close();
  });

  it('generates clean, bounded automatic titles from first user messages', () => {
    assert.equal(generateTitleFromMessage('   '), 'New conversation');
    assert.equal(generateTitleFromMessage('  Chapter 5   outline\nideas  '), 'Chapter 5 outline ideas');
    const longTitle = generateTitleFromMessage('word '.repeat(30));
    assert.ok(longTitle.length <= 74);
    assert.ok(longTitle.endsWith('…'));
  });

  it('enforces authentication and owner isolation on all conversation endpoints', async () => {
    // Missing auth
    assert.equal((await fetch(`${baseUrl}/api/conversations`)).status, 401);
    // Invalid token
    assert.equal(
      (await fetch(`${baseUrl}/api/conversations`, { headers: { Authorization: 'Bearer bad' } })).status,
      401,
    );
    // Non-owner token
    assert.equal(
      (await fetch(`${baseUrl}/api/conversations`, { headers: { Authorization: 'Bearer other-token' } })).status,
      403,
    );
    // Owner cannot read, rename, archive, or delete another user's conversation ID
    const h = { Authorization: 'Bearer owner-token', 'Content-Type': 'application/json' };
    assert.equal((await fetch(`${baseUrl}/api/conversations/${FOREIGN_CONV_UUID}`, { headers: h })).status, 404);
    assert.equal(
      (await fetch(`${baseUrl}/api/conversations/${FOREIGN_CONV_UUID}`, {
        method: 'PATCH',
        headers: h,
        body: JSON.stringify({ title: 'Hijack' }),
      })).status,
      404,
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/conversations/${FOREIGN_CONV_UUID}`, { method: 'DELETE', headers: h })).status,
      404,
    );
  });

  it('supports create, list with pagination, rename, archive, unarchive, and cascading delete', async () => {
    const h = { Authorization: 'Bearer owner-token', 'Content-Type': 'application/json' };

    const c1 = await (await fetch(`${baseUrl}/api/conversations`, { method: 'POST', headers: h, body: '{}' })).json();
    const c2 = await (
      await fetch(`${baseUrl}/api/conversations`, {
        method: 'POST',
        headers: h,
        body: JSON.stringify({ title: 'Second Chat' }),
      })
    ).json();

    assert.equal(c1.conversation.title, 'New conversation');
    assert.equal(c2.conversation.title, 'Second Chat');

    // Pagination (limit=1, offset=0)
    const page1 = await (
      await fetch(`${baseUrl}/api/conversations?limit=1&offset=0`, { headers: h })
    ).json();
    assert.equal(page1.conversations.length, 1);
    assert.equal(page1.pagination.total, 2);
    assert.equal(page1.pagination.hasMore, true);

    // Rename validation (empty rejected)
    const badRename = await fetch(`${baseUrl}/api/conversations/${c1.conversation.id}`, {
      method: 'PATCH',
      headers: h,
      body: JSON.stringify({ title: '   ' }),
    });
    assert.equal(badRename.status, 400);

    // Valid rename
    const renamed = await (
      await fetch(`${baseUrl}/api/conversations/${c1.conversation.id}`, {
        method: 'PATCH',
        headers: h,
        body: JSON.stringify({ title: 'Renamed Novel Notes' }),
      })
    ).json();
    assert.equal(renamed.conversation.title, 'Renamed Novel Notes');
    assert.equal(renamed.conversation.title_is_custom, true);

    // Archive & verify filtered out of active list
    await fetch(`${baseUrl}/api/conversations/${c1.conversation.id}/archive`, { method: 'POST', headers: h });
    const activeList = await (await fetch(`${baseUrl}/api/conversations?archived=false`, { headers: h })).json();
    assert.equal(activeList.conversations.length, 1);
    assert.equal(activeList.conversations[0].id, c2.conversation.id);

    const archivedList = await (await fetch(`${baseUrl}/api/conversations?archived=true`, { headers: h })).json();
    assert.equal(archivedList.conversations.length, 1);
    assert.equal(archivedList.conversations[0].id, c1.conversation.id);

    // Unarchive
    await fetch(`${baseUrl}/api/conversations/${c1.conversation.id}/unarchive`, { method: 'POST', headers: h });
    const restoredList = await (await fetch(`${baseUrl}/api/conversations?archived=false`, { headers: h })).json();
    assert.equal(restoredList.conversations.length, 2);

    // Add a message and verify deleting the conversation cascades to messages
    fakeDb.db.messages.push({
      id: crypto.randomUUID(),
      conversation_id: c1.conversation.id,
      user_id: OWNER_UUID,
      role: 'user',
      content: 'Cascade check',
      status: 'completed',
      created_at: new Date().toISOString(),
    });
    const delRes = await fetch(`${baseUrl}/api/conversations/${c1.conversation.id}`, { method: 'DELETE', headers: h });
    assert.equal(delRes.status, 200);
    assert.equal(fakeDb.db.messages.filter((m) => m.conversation_id === c1.conversation.id).length, 0);
  });

  it('persists first message (auto-creating conversation), subsequent messages, and preserves custom titles', async () => {
    const h = { Authorization: 'Bearer owner-token', 'Content-Type': 'application/json' };

    // 1. First message with no conversationId creates a conversation and saves user + assistant messages
    const sse1 = await fetch(`${baseUrl}/api/chat/completions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({
        model: 'openai:gpt-4o',
        messages: [{ role: 'user', content: 'Draft an opening paragraph about a lighthouse.' }],
        clientMessageId: 'client-msg-1',
        stream: true,
      }),
    });
    const sseText1 = await sse1.text();
    assert.equal(sse1.status, 200);
    assert.match(sseText1, /event: start/);
    assert.match(sseText1, /event: done/);

    const ownerConvs = fakeDb.db.conversations.filter((c) => c.user_id === OWNER_UUID);
    assert.equal(ownerConvs.length, 1);
    const convId = ownerConvs[0].id;
    assert.equal(ownerConvs[0].title, 'Draft an opening paragraph about a lighthouse.');

    // 2. Retrying with the SAME clientMessageId does NOT create a duplicate user message
    await fetch(`${baseUrl}/api/chat/completions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({
        model: 'openai:gpt-4o',
        conversationId: convId,
        messages: [{ role: 'user', content: 'Draft an opening paragraph about a lighthouse.' }],
        clientMessageId: 'client-msg-1',
        stream: false,
      }),
    });
    const userMsgs = fakeDb.db.messages.filter((m) => m.conversation_id === convId && m.role === 'user');
    assert.equal(userMsgs.length, 1);

    // 3. Manually rename, then send another message -> custom title must be preserved
    await fetch(`${baseUrl}/api/conversations/${convId}`, {
      method: 'PATCH',
      headers: h,
      body: JSON.stringify({ title: 'Lighthouse Chapter 1' }),
    });
    await fetch(`${baseUrl}/api/chat/completions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({
        model: 'openai:gpt-4o',
        conversationId: convId,
        messages: [
          { role: 'user', content: 'Draft an opening paragraph about a lighthouse.' },
          { role: 'assistant', content: 'Persistent reply.' },
          { role: 'user', content: 'Make the storm louder.' },
        ],
        clientMessageId: 'client-msg-2',
        stream: false,
      }),
    });

    const loaded = await (await fetch(`${baseUrl}/api/conversations/${convId}`, { headers: h })).json();
    assert.equal(loaded.conversation.title, 'Lighthouse Chapter 1');
    assert.equal(loaded.messages.length, 5); // 1 user + 2 assistant (first + retry) + 1 user + 1 assistant
  });

  it('persists failed and interrupted generations cleanly without marking them completed', async () => {
    const h = { Authorization: 'Bearer owner-token', 'Content-Type': 'application/json' };

    // Failed generation
    streamMode = 'error';
    const errRes = await fetch(`${baseUrl}/api/chat/completions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({
        model: 'openai:gpt-4o',
        messages: [{ role: 'user', content: 'Trigger rate limit' }],
        clientMessageId: 'err-msg-1',
        stream: true,
      }),
    });
    await errRes.text();
    const failedAssistant = fakeDb.db.messages.find((m) => m.role === 'assistant' && m.status === 'failed');
    assert.ok(failedAssistant, 'Failed assistant message should be recorded with status=failed');

    // Interrupted generation (client disconnect mid-stream)
    streamMode = 'slow-abort';
    const abortCtrl = new AbortController();
    const intRes = await fetch(`${baseUrl}/api/chat/completions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({
        model: 'openai:gpt-4o',
        messages: [{ role: 'user', content: 'Interrupt me mid-stream' }],
        clientMessageId: 'int-msg-1',
        stream: true,
      }),
      signal: abortCtrl.signal,
    });
    const reader = intRes.body.getReader();
    await reader.read();
    abortCtrl.abort();
    await reader.cancel().catch(() => {});
    await new Promise((r) => setTimeout(r, 150));

    const interrupted = fakeDb.db.messages.find((m) => m.role === 'assistant' && m.status === 'interrupted');
    assert.ok(interrupted, 'Partial disconnected stream should be saved with status=interrupted, not completed');
    assert.equal(interrupted.content, 'Partial answer');
  });

  it('searches both conversation titles and message contents strictly for the owner', async () => {
    const h = { Authorization: 'Bearer owner-token', 'Content-Type': 'application/json' };

    const c = await (
      await fetch(`${baseUrl}/api/conversations`, {
        method: 'POST',
        headers: h,
        body: JSON.stringify({ title: 'Astrolabe Notes' }),
      })
    ).json();

    fakeDb.db.messages.push({
      id: crypto.randomUUID(),
      conversation_id: c.conversation.id,
      user_id: OWNER_UUID,
      role: 'user',
      content: 'The brass meridian compass points north.',
      status: 'completed',
      created_at: new Date().toISOString(),
    });

    // Search by title
    const byTitle = await (await fetch(`${baseUrl}/api/conversations/search?q=Astrolabe`, { headers: h })).json();
    assert.equal(byTitle.results.length, 1);
    assert.equal(byTitle.results[0].id, c.conversation.id);

    // Search by message content
    const byMsg = await (await fetch(`${baseUrl}/api/conversations/search?q=meridian`, { headers: h })).json();
    assert.equal(byMsg.results.length, 1);
    assert.equal(byMsg.results[0].matchType, 'message');

    // Foreign user's conversation title must NOT appear in owner's search
    const foreignSearch = await (
      await fetch(`${baseUrl}/api/conversations/search?q=Foreign`, { headers: h })
    ).json();
    assert.equal(foreignSearch.results.length, 0);
  });
});
