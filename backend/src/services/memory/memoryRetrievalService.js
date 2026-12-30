// Approved-only, strictly scope-isolated memory retrieval for Phase 8 chat integration.
// - Never retrieves candidate, rejected, or superseded memories.
// - General conversations (projectId = null) receive ONLY global memories.
// - Project conversations receive global memories + ONLY that project's memories.
import { getSupabase } from '../../config/supabase.js';
import { tokenizeForComparison } from './dedupAndConflictService.js';

function scoreMemory(memory, queryTokens, nowMs) {
  const memTokens = new Set(
    tokenizeForComparison(`${memory.content || ''} ${memory.category || ''}`),
  );

  let keywordHits = 0;
  for (const token of queryTokens) {
    if (memTokens.has(token)) keywordHits += 1;
  }

  const keywordScore = queryTokens.length > 0 ? keywordHits / queryTokens.length : 0;
  const importanceScore = ((memory.importance ?? 3) / 5) * 0.35;

  // Mild recency boost (decays over 90 days)
  const updatedMs = memory.updated_at ? Date.parse(memory.updated_at) : nowMs;
  const ageDays = Number.isFinite(updatedMs) ? Math.max(0, (nowMs - updatedMs) / 86400000) : 30;
  const recencyScore = Math.max(0, 1 - ageDays / 90) * 0.15;

  // Recurring instructions & writing preferences have a gentle baseline relevance
  const baselineBoost =
    memory.category === 'writing_preferences' ||
    memory.category === 'recurring_instructions' ||
    memory.category === 'user_preferences'
      ? 0.2
      : 0;

  return Number((keywordScore * 1.4 + importanceScore + recencyScore + baselineBoost).toFixed(4));
}

export function createMemoryRetrievalService({ supabaseClient = null } = {}) {
  function db() {
    return supabaseClient ?? getSupabase();
  }

  async function retrieveForChat({
    userId,
    projectId = null,
    query = '',
    maxGlobal = 5,
    maxProject = 8,
  }) {
    if (!userId) {
      return { globalMemories: [], projectMemories: [] };
    }

    // 1. Fetch approved GLOBAL memories for this owner
    const { data: globalRows, error: globalErr } = await db()
      .from('memories')
      .select(
        'id, user_id, project_id, scope_type, category, memory_type, content, importance, source_summary, updated_at, status',
      )
      .eq('user_id', userId)
      .eq('status', 'approved')
      .eq('scope_type', 'global')
      .is('project_id', null)
      .limit(100);

    if (globalErr) {
      throw globalErr;
    }

    // 2. Fetch approved PROJECT memories ONLY when projectId is verified on backend
    let projectRows = [];
    if (projectId) {
      const { data: projData, error: projErr } = await db()
        .from('memories')
        .select(
          'id, user_id, project_id, scope_type, category, memory_type, content, importance, source_summary, updated_at, status',
        )
        .eq('user_id', userId)
        .eq('status', 'approved')
        .eq('scope_type', 'project')
        .eq('project_id', projectId)
        .limit(150);

      if (projErr) {
        throw projErr;
      }
      projectRows = projData ?? [];
    }

    const queryTokens = tokenizeForComparison(query);
    const nowMs = Date.now();

    // Defensive post-query verification of owner, status, and scope
    const safeGlobals = (globalRows ?? [])
      .filter(
        (m) =>
          m.user_id === userId &&
          m.status === 'approved' &&
          m.scope_type === 'global' &&
          m.project_id === null,
      )
      .map((m) => ({ ...m, _score: scoreMemory(m, queryTokens, nowMs) }))
      .sort((a, b) => b._score - a._score)
      .slice(0, maxGlobal);

    const safeProjects = projectRows
      .filter(
        (m) =>
          m.user_id === userId &&
          m.status === 'approved' &&
          m.scope_type === 'project' &&
          m.project_id === projectId,
      )
      .map((m) => ({ ...m, _score: scoreMemory(m, queryTokens, nowMs) }))
      .sort((a, b) => b._score - a._score)
      .slice(0, maxProject);

    return {
      globalMemories: safeGlobals,
      projectMemories: safeProjects,
    };
  }

  return {
    retrieveForChat,
  };
}

export const defaultMemoryRetrievalService = createMemoryRetrievalService();
