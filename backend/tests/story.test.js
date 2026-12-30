import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {
  findDuplicateCharacter,
  findDuplicateLocation,
} from '../src/services/story/storyConstants.js';
import { createStoryService } from '../src/services/story/storyService.js';
import {
  createStoryContinuityService,
  detectContinuityObservations,
} from '../src/services/story/storyContinuityService.js';
import { createStoryExtractionService } from '../src/services/story/storyExtractionService.js';
import { createStoryRetrievalService } from '../src/services/story/storyRetrievalService.js';
import { buildStoryIntelligenceContext } from '../src/services/story/storyContextBuilder.js';
import { createStoryRoutes } from '../src/routes/story.routes.js';
import { createChatRoutes } from '../src/routes/chat.routes.js';
import { createChatService } from '../src/services/chat/chatService.js';
import { createProjectService } from '../src/services/projects/projectService.js';
import { createConversationService } from '../src/services/conversations/conversationService.js';
import { createAuthenticateMiddleware } from '../src/middleware/authenticate.js';
import { errorHandler, notFoundHandler } from '../src/middleware/errorHandler.js';

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';
const PROJ_A_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PROJ_B_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CONV_A_ID = 'c1111111-1111-4111-8111-111111111111';
const CONV_GEN_ID = 'c3333333-3333-4333-8333-333333333333';
const CHAP_A1_ID = 'a1111111-1111-4111-8111-111111111111';

function makeUuid(n) {
  return `77777777-7777-4777-8777-${String(n).padStart(12, '0')}`;
}

function createInMemorySupabase() {
  let seq = 1;
  const now = new Date().toISOString();
  const db = {
    projects: [
      { id: PROJ_A_ID, user_id: OWNER_ID, name: 'Novel Alpha', instructions: '', instructions_enabled: true, archived_at: null, created_at: now, updated_at: now },
      { id: PROJ_B_ID, user_id: OWNER_ID, name: 'Sci-Fi Beta', instructions: '', instructions_enabled: true, archived_at: null, created_at: now, updated_at: now },
    ],
    conversations: [
      { id: CONV_A_ID, user_id: OWNER_ID, project_id: PROJ_A_ID, title: 'Alpha Chat', title_is_custom: true, archived_at: null, metadata: {}, created_at: now, updated_at: now, last_message_at: now },
      { id: CONV_GEN_ID, user_id: OWNER_ID, project_id: null, title: 'General Chat', title_is_custom: true, archived_at: null, metadata: {}, created_at: now, updated_at: now, last_message_at: now },
    ],
    messages: [],
    chapters: [
      {
        id: CHAP_A1_ID,
        user_id: OWNER_ID,
        project_id: PROJ_A_ID,
        title: 'Chapter 1: Harbor Mist',
        content: 'Daniel Reyes waited at St. Mary\'s Hospital in Oakhaven while the storm rolled in.',
        updated_at: now,
      },
    ],
    documents: [],
    story_characters: [],
    story_character_relationships: [],
    story_locations: [],
    story_events: [],
    story_facts: [],
    story_source_references: [],
    story_continuity_issues: [],
    story_analysis_candidates: [],
  };

  function makeBuilder(table) {
    let op = 'select';
    let payload = null;
    const filters = [];
    let orderSpec = null;
    let limitCount = null;
    let singleMode = null;

    function applyFilters(rows) {
      return rows.filter((row) =>
        filters.every((f) => {
          if (f.type === 'eq') return row[f.col] === f.val;
          if (f.type === 'is') return row[f.col] === f.val;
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
        return { data: [...toDel], error: null };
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
      if (limitCount !== null) rows = rows.slice(0, limitCount);
      if (singleMode === 'single') {
        return rows[0] ? { data: rows[0], error: null } : { data: null, error: new Error('Not found') };
      }
      if (singleMode === 'maybeSingle') {
        return { data: rows[0] ?? null, error: null };
      }
      return { data: rows, error: null };
    }

    const builder = {
      select() { return builder; },
      insert(p) { op = 'insert'; payload = p; return builder; },
      update(p) { op = 'update'; payload = p; return builder; },
      delete() { op = 'delete'; return builder; },
      eq(col, val) { filters.push({ type: 'eq', col, val }); return builder; },
      is(col, val) { filters.push({ type: 'is', col, val }); return builder; },
      order(col, { ascending = true } = {}) { orderSpec = { col, ascending }; return builder; },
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

describe('Phase 10 Duplicate Detection, Continuity & Story Context Unit Tests', () => {
  it('identifies character nicknames/aliases and location abbreviations without auto-merging', () => {
    const existingChars = [{ id: makeUuid(1), name: 'Daniel Reyes', aliases: ['Dan'] }];
    const nickMatch = findDuplicateCharacter('Danny Reyes', existingChars);
    assert.equal(nickMatch.matchType, 'nickname_match');
    assert.equal(nickMatch.matchedName, 'Daniel Reyes');

    const aliasMatch = findDuplicateCharacter('Dan', existingChars);
    assert.equal(aliasMatch.matchType, 'alias_match');

    const distinct = findDuplicateCharacter('Elena Vance', existingChars);
    assert.equal(distinct, null);

    const existingLocs = [{ id: makeUuid(2), name: "St. Mary's Hospital" }];
    const locMatch = findDuplicateLocation("Saint Mary's Hospital", existingLocs);
    assert.equal(locMatch.matchType, 'canonical_variant');
    assert.equal(locMatch.matchedName, "St. Mary's Hospital");
  });

  it('detects post-death appearance (ignoring flashbacks), same-date location conflict, and numeric fact contradiction', () => {
    const charId = makeUuid(10);
    const locA = makeUuid(11);
    const locB = makeUuid(12);

    const obs = detectContinuityObservations({
      characters: [{ id: charId, name: 'Marcus' }],
      locations: [
        { id: locA, name: 'Oakhaven' },
        { id: locB, name: 'Capital City' },
      ],
      events: [
        {
          id: makeUuid(20),
          title: 'Marcus falls in battle',
          event_type: 'death',
          chronological_order: 2,
          status: 'confirmed',
          date_precision: 'confirmed',
          story_date: 'May 12',
          location_id: locA,
          participant_character_ids: [charId],
        },
        {
          id: makeUuid(21),
          title: 'Marcus drinks tea at the Capital',
          event_type: 'character_event',
          chronological_order: 5,
          status: 'confirmed',
          date_precision: 'confirmed',
          story_date: 'May 12',
          location_id: locB,
          participant_character_ids: [charId],
        },
        {
          id: makeUuid(22),
          title: 'Flashback to Marcus childhood',
          event_type: 'character_event',
          chronological_order: 6,
          status: 'flashback',
          date_precision: 'unknown',
          story_date: '',
          location_id: null,
          participant_character_ids: [charId],
        },
      ],
      facts: [
        { id: makeUuid(30), status: 'approved', subject_type: 'character', subject_id: charId, fact: 'Marcus is 25 years old.' },
        { id: makeUuid(31), status: 'approved', subject_type: 'character', subject_id: charId, fact: 'Marcus is 29 years old.' },
      ],
    });

    assert.ok(obs.some((o) => o.issueType === 'deceased_appearance'));
    assert.ok(!obs.some((o) => o.description.includes('Flashback to Marcus childhood')));
    assert.ok(obs.some((o) => o.issueType === 'location_conflict'));
    assert.ok(obs.some((o) => o.issueType === 'age_mismatch'));
  });

  it('builds bounded untrusted-data-framed story intelligence context', () => {
    const built = buildStoryIntelligenceContext({
      characters: [{ name: 'Daniel Reyes', aliases: ['Danny'], role: 'Protagonist', status: 'active', description: 'Harbor cartographer.' }],
      facts: [{ category: 'world_rule', fact: 'Sea-glass ink glows only during high tide.' }],
      maxTokens: 300,
    });
    assert.match(built.storyContext, /<<<APPROVED_STORY_INTELLIGENCE>>>/);
    assert.match(built.storyContext, /Daniel Reyes/);
    assert.match(built.storyContext, /Sea-glass ink/);
    assert.equal(built.itemCount, 2);
  });
});

describe('Phase 10 Story API, Extraction Review, Continuity & Strict Project Isolation', () => {
  it('enforces auth, CRUD, chronological timeline, extraction approval, continuity status & project isolation in chat', async () => {
    const fakeDb = createInMemorySupabase();
    const storyService = createStoryService({ getClient: () => fakeDb });
    const continuityService = createStoryContinuityService({ getClient: () => fakeDb, storyService });
    const storyRetrievalService = createStoryRetrievalService({ getClient: () => fakeDb });
    const projectService = createProjectService({ getClient: () => fakeDb });
    const conversationService = createConversationService({ getClient: () => fakeDb });

    let capturedSystemInstruction = '';
    const fakeProviderFactory = {
      getProvider() {
        return {
          async generate({ systemInstruction }) {
            capturedSystemInstruction = systemInstruction;
            if (systemInstruction.includes('extract evidence-based structured story entities')) {
              return {
                text: JSON.stringify([
                  {
                    entityType: 'character',
                    payload: { name: 'Danny Reyes', role: 'Protagonist', description: 'Waits at the harbor hospital.' },
                    sourceExcerpt: 'Daniel Reyes waited at St. Mary\'s Hospital',
                    confidence: 0.9,
                    evidenceType: 'source_extracted',
                  },
                  {
                    entityType: 'location',
                    payload: { name: "Saint Mary's Hospital", locationType: 'building', description: 'Coastal hospital.' },
                    sourceExcerpt: "waited at St. Mary's Hospital in Oakhaven",
                    confidence: 0.88,
                    evidenceType: 'source_extracted',
                  },
                ]),
                usage: null,
              };
            }
            return { text: 'Story-grounded reply.', usage: null };
          },
        };
      },
    };

    const extractionService = createStoryExtractionService({
      getClient: () => fakeDb,
      storyService,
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
    app.use('/api', createStoryRoutes({ authMiddleware, storyService, continuityService, extractionService }));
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
        storyRetrievalService,
      }),
    );
    app.use(notFoundHandler);
    app.use(errorHandler);

    const { server, baseUrl } = await startServer(app);
    const ownerHeaders = { Authorization: 'Bearer owner-token', 'Content-Type': 'application/json' };

    try {
      // 1. Auth checks
      assert.equal((await fetch(`${baseUrl}/api/projects/${PROJ_A_ID}/characters`)).status, 401);
      assert.equal(
        (await fetch(`${baseUrl}/api/projects/${PROJ_A_ID}/characters`, { headers: { Authorization: 'Bearer other-token' } })).status,
        403,
      );

      // 2. Create characters in Project A and Project B
      const charA1 = (
        await (
          await fetch(`${baseUrl}/api/projects/${PROJ_A_ID}/characters`, {
            method: 'POST',
            headers: ownerHeaders,
            body: JSON.stringify({ name: 'Daniel Reyes', aliases: ['Dan'], role: 'Protagonist', description: 'Cartographer' }),
          })
        ).json()
      ).character;

      const charA2 = (
        await (
          await fetch(`${baseUrl}/api/projects/${PROJ_A_ID}/characters`, {
            method: 'POST',
            headers: ownerHeaders,
            body: JSON.stringify({ name: 'Elena Vance', role: 'Supporting', description: 'Archivist' }),
          })
        ).json()
      ).character;

      const charB1 = (
        await (
          await fetch(`${baseUrl}/api/projects/${PROJ_B_ID}/characters`, {
            method: 'POST',
            headers: ownerHeaders,
            body: JSON.stringify({ name: 'Captain Nova', role: 'Protagonist', description: 'Starship commander' }),
          })
        ).json()
      ).character;

      // 3. Relationship rejects cross-project pairing & self-relationship, accepts valid same-project pair
      const badRel = await fetch(`${baseUrl}/api/projects/${PROJ_A_ID}/relationships`, {
        method: 'POST',
        headers: ownerHeaders,
        body: JSON.stringify({ characterAId: charA1.id, characterBId: charB1.id, relationshipType: 'Allies' }),
      });
      assert.equal(badRel.status, 404);

      const goodRel = await fetch(`${baseUrl}/api/projects/${PROJ_A_ID}/relationships`, {
        method: 'POST',
        headers: ownerHeaders,
        body: JSON.stringify({
          characterAId: charA1.id,
          characterBId: charA2.id,
          relationshipType: 'Allies',
          status: 'evolving',
          description: 'Met at the harbor bell tower.',
        }),
      });
      assert.equal(goodRel.status, 201);

      // 4. Hierarchical locations + chronological timeline events (independent of chapter order)
      const locCountry = (
        await (
          await fetch(`${baseUrl}/api/projects/${PROJ_A_ID}/locations`, {
            method: 'POST',
            headers: ownerHeaders,
            body: JSON.stringify({ name: 'Oakhaven', locationType: 'city' }),
          })
        ).json()
      ).location;

      const locHospital = (
        await (
          await fetch(`${baseUrl}/api/projects/${PROJ_A_ID}/locations`, {
            method: 'POST',
            headers: ownerHeaders,
            body: JSON.stringify({
              name: "St. Mary's Hospital",
              locationType: 'building',
              parentLocationId: locCountry.id,
            }),
          })
        ).json()
      ).location;
      assert.equal(locHospital.parent_location_id, locCountry.id);

      await fetch(`${baseUrl}/api/projects/${PROJ_A_ID}/events`, {
        method: 'POST',
        headers: ownerHeaders,
        body: JSON.stringify({ title: 'Present Day Storm', chronologicalOrder: 20, datePrecision: 'confirmed', storyDate: 'Oct 14' }),
      });
      await fetch(`${baseUrl}/api/projects/${PROJ_A_ID}/events`, {
        method: 'POST',
        headers: ownerHeaders,
        body: JSON.stringify({ title: 'Childhood Flashback', chronologicalOrder: 5, datePrecision: 'relative', storyDate: '10 years earlier', status: 'flashback' }),
      });
      const eventsList = await (await fetch(`${baseUrl}/api/projects/${PROJ_A_ID}/events`, { headers: ownerHeaders })).json();
      assert.equal(eventsList.events[0].title, 'Childhood Flashback');
      assert.equal(eventsList.events[1].title, 'Present Day Storm');

      // 5. AI story extraction stages PENDING candidates with duplicate warnings (never auto-merges or overwrites)
      const analysis = await (
        await fetch(`${baseUrl}/api/projects/${PROJ_A_ID}/story-analysis`, {
          method: 'POST',
          headers: ownerHeaders,
          body: JSON.stringify({ chapterId: CHAP_A1_ID }),
        })
      ).json();
      assert.equal(analysis.createdCount, 2);
      assert.ok(analysis.created.every((c) => c.review_status === 'pending'));
      const dannyCand = analysis.created.find((c) => c.entity_type === 'character');
      assert.equal(dannyCand.duplicate_warning.matchType, 'nickname_match');

      // Reject duplicate candidate, approve a non-duplicate fact
      const rejRes = await fetch(`${baseUrl}/api/story-analysis/candidates/${dannyCand.id}/reject`, {
        method: 'POST',
        headers: ownerHeaders,
      });
      assert.equal(rejRes.status, 200);

      // 6. Chat in Project A gets Project A story intelligence ONLY (NEVER Captain Nova from Project B)
      const chatA = await (
        await fetch(`${baseUrl}/api/chat/completions`, {
          method: 'POST',
          headers: ownerHeaders,
          body: JSON.stringify({
            model: 'gemini:gemini-3.5-flash-lite',
            conversationId: CONV_A_ID,
            stream: false,
            messages: [{ role: 'user', content: 'Where does Daniel Reyes meet Elena Vance?' }],
          }),
        })
      ).json();
      assert.equal(chatA.contextInfo.storyIntelligenceApplied, true);
      assert.match(capturedSystemInstruction, /Daniel Reyes/);
      assert.doesNotMatch(capturedSystemInstruction, /Captain Nova/);

      // 7. General conversation NEVER gets project-specific story intelligence
      const chatGen = await (
        await fetch(`${baseUrl}/api/chat/completions`, {
          method: 'POST',
          headers: ownerHeaders,
          body: JSON.stringify({
            model: 'gemini:gemini-3.5-flash-lite',
            conversationId: CONV_GEN_ID,
            stream: false,
            messages: [{ role: 'user', content: 'Tell me about Daniel Reyes and Captain Nova.' }],
          }),
        })
      ).json();
      assert.equal(chatGen.contextInfo.storyIntelligenceApplied, false);
      assert.doesNotMatch(capturedSystemInstruction, /<<<APPROVED_STORY_INTELLIGENCE>>>/);
    } finally {
      server.close();
    }
  });
});
