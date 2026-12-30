import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import express from 'express';
import { createAuthenticateMiddleware } from '../src/middleware/authenticate.js';
import { createProjectService } from '../src/services/projects/projectService.js';
import { createConversationService } from '../src/services/conversations/conversationService.js';
import { createProjectsRoutes } from '../src/routes/projects.routes.js';
import { createConversationsRoutes } from '../src/routes/conversations.routes.js';
import { createChatRoutes } from '../src/routes/chat.routes.js';
import { createProviderFactory } from '../src/services/ai/providerFactory.js';
import { createChatService, SERVER_SYSTEM_INSTRUCTION } from '../src/services/chat/chatService.js';
import { errorHandler, notFoundHandler } from '../src/middleware/errorHandler.js';

const OWNER_UUID = '11111111-1111-4111-8111-111111111111';
const OTHER_UUID = '22222222-2222-4222-8222-222222222222';
const FOREIGN_PROJECT_UUID = '88888888-8888-4888-8888-888888888888';

function createInMemorySupabase() {
  const db = {
    projects: [],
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
      order(col, { ascending = true } = {}) {
        state.orders.push({ col, ascending });
        return builder;
      },
      range(from, to) {
        state.rangeBounds = [from, to];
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
        const defaults =
          table === 'projects'
            ? { description: '', instructions: '', archived_at: null, metadata: {} }
            : table === 'conversations'
              ? {
                  project_id: null,
                  title_is_custom: false,
                  archived_at: null,
                  last_message_at: now,
                  metadata: {},
                }
              : { model: null, status: 'completed', client_message_id: null, metadata: {} };
        const row = {
          id: crypto.randomUUID(),
          created_at: now,
          updated_at: now,
          ...defaults,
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
        // Emulate ON DELETE SET NULL on conversations.project_id
        if (table === 'projects') {
          db.conversations.forEach((c) => {
            if (deletedIds.has(c.project_id)) c.project_id = null;
          });
        }
        const deleted = matched.map((r) => ({ ...r }));
        const data = state.wantMaybeSingle ? (deleted[0] ?? null) : deleted;
        return { data, error: null };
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

describe('Phase 5 Projects, Conversation Assignment, Security & Strict AI Instruction Isolation', () => {
  let server;
  let baseUrl;
  let fakeDb;
  let capturedSystemInstructions = [];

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

    const projectService = createProjectService({ getClient: () => fakeDb });
    const conversationService = createConversationService({ getClient: () => fakeDb });

    const mockConfig = { openaiApiKey: 'mock-key', geminiApiKey: '', aiRequestTimeoutMs: 10_000 };
    const mockAdapter = {
      id: 'openai',
      name: 'OpenAI',
      async generate({ systemInstruction }) {
        capturedSystemInstructions.push(systemInstruction);
        return { text: 'OK', usage: { totalTokens: 5 } };
      },
      async stream({ systemInstruction, onDelta }) {
        capturedSystemInstructions.push(systemInstruction);
        onDelta('Streamed OK');
        return { text: 'Streamed OK', usage: { totalTokens: 5 } };
      },
    };

    const providerFactory = createProviderFactory({
      config: mockConfig,
      adapterOverrides: { openai: mockAdapter },
    });
    const chatService = createChatService({ config: mockConfig, providerFactory });

    const app = express();
    app.use(express.json());
    app.use('/api/projects', createProjectsRoutes({ authMiddleware, projectService }));
    app.use(
      '/api/conversations',
      createConversationsRoutes({ authMiddleware, conversationService, projectService }),
    );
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
    capturedSystemInstructions = [];

    // Seed a foreign-owned project to verify strict cross-owner isolation
    fakeDb.db.projects.push({
      id: FOREIGN_PROJECT_UUID,
      user_id: OTHER_UUID,
      name: 'Foreign Secret Project',
      description: 'Belongs to another user',
      instructions: 'SECRET_FOREIGN_INSTRUCTIONS',
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
      archived_at: null,
      metadata: {},
    });
  });

  after(() => {
    server.close();
  });

  it('enforces authentication and owner isolation on project endpoints and cross-owner assignment', async () => {
    assert.equal((await fetch(`${baseUrl}/api/projects`)).status, 401);
    assert.equal(
      (await fetch(`${baseUrl}/api/projects`, { headers: { Authorization: 'Bearer bad' } })).status,
      401,
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/projects`, { headers: { Authorization: 'Bearer other-token' } })).status,
      403,
    );

    const h = { Authorization: 'Bearer owner-token', 'Content-Type': 'application/json' };
    assert.equal((await fetch(`${baseUrl}/api/projects/${FOREIGN_PROJECT_UUID}`, { headers: h })).status, 404);
    assert.equal(
      (await fetch(`${baseUrl}/api/projects/${FOREIGN_PROJECT_UUID}`, {
        method: 'PATCH',
        headers: h,
        body: JSON.stringify({ name: 'Hijack' }),
      })).status,
      404,
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/projects/${FOREIGN_PROJECT_UUID}`, { method: 'DELETE', headers: h })).status,
      404,
    );

    // Owner cannot create a conversation inside another owner's project
    const badConv = await fetch(`${baseUrl}/api/conversations`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ title: 'Sneaky', projectId: FOREIGN_PROJECT_UUID }),
    });
    assert.equal(badConv.status, 404);
  });

  it('supports project CRUD, archive/restore, conversation assignment, and preserves conversations on delete', async () => {
    const h = { Authorization: 'Bearer owner-token', 'Content-Type': 'application/json' };

    // Empty name rejected
    assert.equal(
      (await fetch(`${baseUrl}/api/projects`, {
        method: 'POST',
        headers: h,
        body: JSON.stringify({ name: '   ' }),
      })).status,
      400,
    );

    // Create project
    const created = await (
      await fetch(`${baseUrl}/api/projects`, {
        method: 'POST',
        headers: h,
        body: JSON.stringify({
          name: 'The Glass Meridian',
          description: 'Speculative novel',
          instructions: 'Write in close third person.',
        }),
      })
    ).json();
    const projectId = created.project.id;
    assert.equal(created.project.name, 'The Glass Meridian');

    // Update project details & instructions
    const updated = await (
      await fetch(`${baseUrl}/api/projects/${projectId}`, {
        method: 'PATCH',
        headers: h,
        body: JSON.stringify({ name: 'Glass Meridian Rev 2', instructions: 'Updated canon rule.' }),
      })
    ).json();
    assert.equal(updated.project.name, 'Glass Meridian Rev 2');
    assert.equal(updated.project.instructions, 'Updated canon rule.');

    // Archive and restore
    await fetch(`${baseUrl}/api/projects/${projectId}/archive`, { method: 'POST', headers: h });
    const activeOnly = await (await fetch(`${baseUrl}/api/projects?archived=false`, { headers: h })).json();
    assert.equal(activeOnly.projects.length, 0);
    const archivedOnly = await (await fetch(`${baseUrl}/api/projects?archived=true`, { headers: h })).json();
    assert.equal(archivedOnly.projects.length, 1);

    await fetch(`${baseUrl}/api/projects/${projectId}/restore`, { method: 'POST', headers: h });
    const restored = await (await fetch(`${baseUrl}/api/projects?archived=false`, { headers: h })).json();
    assert.equal(restored.projects.length, 1);

    // Create a general conversation, assign it to the project, list project conversations, then delete project
    const conv = await (
      await fetch(`${baseUrl}/api/conversations`, {
        method: 'POST',
        headers: h,
        body: JSON.stringify({ title: 'Chapter 1 Draft' }),
      })
    ).json();
    const convId = conv.conversation.id;

    const assigned = await (
      await fetch(`${baseUrl}/api/conversations/${convId}/project`, {
        method: 'PATCH',
        headers: h,
        body: JSON.stringify({ projectId }),
      })
    ).json();
    assert.equal(assigned.conversation.project_id, projectId);

    const projConvs = await (
      await fetch(`${baseUrl}/api/projects/${projectId}/conversations`, { headers: h })
    ).json();
    assert.equal(projConvs.conversations.length, 1);
    assert.equal(projConvs.conversations[0].id, convId);

    // Deleting project MUST preserve the conversation with project_id = null
    const delRes = await (
      await fetch(`${baseUrl}/api/projects/${projectId}`, { method: 'DELETE', headers: h })
    ).json();
    assert.equal(delRes.deleted, true);
    assert.equal(delRes.preservedConversations, true);

    const preserved = await (await fetch(`${baseUrl}/api/conversations/${convId}`, { headers: h })).json();
    assert.equal(preserved.conversation.id, convId);
    assert.equal(preserved.conversation.project_id, null);
  });

  it('enforces strict Project A vs Project B vs General AI instruction isolation and reflects moves/edits', async () => {
    const h = { Authorization: 'Bearer owner-token', 'Content-Type': 'application/json' };

    const projA = (
      await (
        await fetch(`${baseUrl}/api/projects`, {
          method: 'POST',
          headers: h,
          body: JSON.stringify({
            name: 'Project Alpha',
            instructions: 'RULE_ALPHA_ONLY: Use maritime metaphors.',
          }),
        })
      ).json()
    ).project;

    const projB = (
      await (
        await fetch(`${baseUrl}/api/projects`, {
          method: 'POST',
          headers: h,
          body: JSON.stringify({
            name: 'Project Beta',
            instructions: 'RULE_BETA_ONLY: Answer in terse bullet points.',
          }),
        })
      ).json()
    ).project;

    // 1. General conversation (no project) receives ONLY base system instruction
    await fetch(`${baseUrl}/api/chat/completions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({
        model: 'openai:gpt-4o',
        messages: [{ role: 'user', content: 'General question' }],
        stream: false,
      }),
    });
    assert.equal(capturedSystemInstructions[0], SERVER_SYSTEM_INSTRUCTION);
    assert.equal(capturedSystemInstructions[0].includes('RULE_ALPHA_ONLY'), false);
    assert.equal(capturedSystemInstructions[0].includes('RULE_BETA_ONLY'), false);

    // 2. Project A conversation receives ONLY Project A instructions
    const chatA = await (
      await fetch(`${baseUrl}/api/chat/completions`, {
        method: 'POST',
        headers: h,
        body: JSON.stringify({
          model: 'openai:gpt-4o',
          projectId: projA.id,
          messages: [{ role: 'user', content: 'Alpha scene' }],
          stream: false,
        }),
      })
    ).json();
    assert.match(capturedSystemInstructions[1], /RULE_ALPHA_ONLY/);
    assert.equal(capturedSystemInstructions[1].includes('RULE_BETA_ONLY'), false);
    assert.equal(capturedSystemInstructions[1].includes('SECRET_FOREIGN_INSTRUCTIONS'), false);

    // 3. Project B conversation receives ONLY Project B instructions
    await fetch(`${baseUrl}/api/chat/completions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({
        model: 'openai:gpt-4o',
        projectId: projB.id,
        messages: [{ role: 'user', content: 'Beta outline' }],
        stream: false,
      }),
    });
    assert.match(capturedSystemInstructions[2], /RULE_BETA_ONLY/);
    assert.equal(capturedSystemInstructions[2].includes('RULE_ALPHA_ONLY'), false);

    // 4. Move Project A's conversation to Project B -> future response uses Project B instructions, old messages preserved
    await fetch(`${baseUrl}/api/conversations/${chatA.conversationId}/project`, {
      method: 'PATCH',
      headers: h,
      body: JSON.stringify({ projectId: projB.id }),
    });
    await fetch(`${baseUrl}/api/chat/completions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({
        model: 'openai:gpt-4o',
        conversationId: chatA.conversationId,
        messages: [
          { role: 'user', content: 'Alpha scene' },
          { role: 'assistant', content: 'OK' },
          { role: 'user', content: 'Continue under Beta' },
        ],
        stream: false,
      }),
    });
    assert.match(capturedSystemInstructions[3], /RULE_BETA_ONLY/);
    assert.equal(capturedSystemInstructions[3].includes('RULE_ALPHA_ONLY'), false);

    // 5. Edit Project B instructions -> next response uses updated instructions
    await fetch(`${baseUrl}/api/projects/${projB.id}`, {
      method: 'PATCH',
      headers: h,
      body: JSON.stringify({ instructions: 'RULE_BETA_EDITED_V2' }),
    });
    await fetch(`${baseUrl}/api/chat/completions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({
        model: 'openai:gpt-4o',
        conversationId: chatA.conversationId,
        messages: [{ role: 'user', content: 'After edit' }],
        stream: false,
      }),
    });
    assert.match(capturedSystemInstructions[4], /RULE_BETA_EDITED_V2/);
    assert.equal(capturedSystemInstructions[4].includes('RULE_BETA_ONLY'), false);

    // Verify original message history in chatA was preserved untouched
    const convHistory = await (
      await fetch(`${baseUrl}/api/conversations/${chatA.conversationId}`, { headers: h })
    ).json();
    assert.equal(convHistory.messages[0].content, 'Alpha scene');
    assert.equal(convHistory.messages[1].content, 'OK');
  });
});
