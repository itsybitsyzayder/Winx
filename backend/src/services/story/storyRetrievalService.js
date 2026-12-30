// Approved-only, strictly project-isolated story intelligence retrieval for chat (Phase 10).
// - NEVER runs for general conversations (projectId === null).
// - NEVER retrieves entities from unrelated projects.
// - NEVER injects unapproved or rejected story facts or pending extraction candidates.
import { getSupabase } from '../../config/supabase.js';
import { tokenizeForComparison } from '../memory/dedupAndConflictService.js';

function relevanceScore(text, queryTokens) {
  if (queryTokens.length === 0) return 0.1;
  const tokens = new Set(tokenizeForComparison(text));
  let hits = 0;
  for (const t of queryTokens) {
    if (tokens.has(t)) hits += 1;
  }
  return hits / queryTokens.length;
}

export function createStoryRetrievalService({ getClient = () => getSupabase() } = {}) {
  async function retrieveForChat({
    userId,
    projectId = null,
    query = '',
    maxCharacters = 4,
    maxRelationships = 4,
    maxEvents = 4,
    maxLocations = 3,
    maxFacts = 5,
  }) {
    // Global conversations MUST NOT automatically retrieve project-specific story info
    if (!userId || !projectId) {
      return {
        characters: [],
        relationships: [],
        events: [],
        locations: [],
        facts: [],
      };
    }

    const supabase = getClient();
    const [charsRes, relsRes, eventsRes, locsRes, factsRes] = await Promise.all([
      supabase
        .from('story_characters')
        .select('id, user_id, project_id, name, aliases, role, description, status')
        .eq('user_id', userId)
        .eq('project_id', projectId)
        .limit(80),
      supabase
        .from('story_character_relationships')
        .select('id, user_id, project_id, character_a_id, character_b_id, relationship_type, description, status')
        .eq('user_id', userId)
        .eq('project_id', projectId)
        .limit(80),
      supabase
        .from('story_events')
        .select('id, user_id, project_id, title, description, event_type, story_date, date_precision, chronological_order, status')
        .eq('user_id', userId)
        .eq('project_id', projectId)
        .order('chronological_order', { ascending: true })
        .limit(80),
      supabase
        .from('story_locations')
        .select('id, user_id, project_id, name, location_type, description')
        .eq('user_id', userId)
        .eq('project_id', projectId)
        .limit(60),
      supabase
        .from('story_facts')
        .select('id, user_id, project_id, category, fact, status, source_reference')
        .eq('user_id', userId)
        .eq('project_id', projectId)
        .eq('status', 'approved')
        .limit(100),
    ]);

    const queryTokens = tokenizeForComparison(query);

    const safeFilter = (rows) =>
      (rows ?? []).filter((r) => r.user_id === userId && r.project_id === projectId);

    const allChars = safeFilter(charsRes.data);
    const charNameById = new Map(allChars.map((c) => [c.id, c.name]));

    const rankedChars = allChars
      .map((c) => ({
        ...c,
        _score: relevanceScore(
          `${c.name} ${(c.aliases || []).join(' ')} ${c.role} ${c.description}`,
          queryTokens,
        ),
      }))
      .filter((c) => c._score > 0)
      .sort((a, b) => b._score - a._score)
      .slice(0, maxCharacters);

    const rankedRels = safeFilter(relsRes.data)
      .map((r) => {
        const nameA = charNameById.get(r.character_a_id) || 'Character';
        const nameB = charNameById.get(r.character_b_id) || 'Character';
        return {
          ...r,
          characterAName: nameA,
          characterBName: nameB,
          _score: relevanceScore(
            `${nameA} ${nameB} ${r.relationship_type} ${r.description}`,
            queryTokens,
          ),
        };
      })
      .filter((r) => r._score > 0)
      .sort((a, b) => b._score - a._score)
      .slice(0, maxRelationships);

    const rankedEvents = safeFilter(eventsRes.data)
      .map((e) => ({
        ...e,
        _score: relevanceScore(`${e.title} ${e.description} ${e.story_date}`, queryTokens),
      }))
      .filter((e) => e._score > 0)
      .sort((a, b) => b._score - a._score)
      .slice(0, maxEvents);

    const rankedLocations = safeFilter(locsRes.data)
      .map((l) => ({
        ...l,
        _score: relevanceScore(`${l.name} ${l.location_type} ${l.description}`, queryTokens),
      }))
      .filter((l) => l._score > 0)
      .sort((a, b) => b._score - a._score)
      .slice(0, maxLocations);

    const rankedFacts = safeFilter(factsRes.data)
      .filter((f) => f.status === 'approved')
      .map((f) => ({
        ...f,
        _score: relevanceScore(`${f.category} ${f.fact}`, queryTokens),
      }))
      .filter((f) => f._score > 0)
      .sort((a, b) => b._score - a._score)
      .slice(0, maxFacts);

    return {
      characters: rankedChars,
      relationships: rankedRels,
      events: rankedEvents,
      locations: rankedLocations,
      facts: rankedFacts,
    };
  }

  return { retrieveForChat };
}

export const defaultStoryRetrievalService = createStoryRetrievalService();
