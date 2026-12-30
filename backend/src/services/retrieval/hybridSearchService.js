// Hybrid retrieval service combining pgvector semantic search and PostgreSQL
// full-text keyword search using Reciprocal Rank Fusion (RRF).
// Strictly enforces owner and project isolation at the database query layer.
import { getSupabase } from '../../config/supabase.js';
import { isValidUuid } from '../conversations/conversationService.js';
import { defaultEmbeddingService } from './embeddingService.js';
import { KnowledgeError, formatPgVector } from './indexingService.js';

export const DEFAULT_VECTOR_CANDIDATES = 12;
export const DEFAULT_KEYWORD_CANDIDATES = 12;
export const DEFAULT_FINAL_RESULTS = 6;
export const DEFAULT_RRF_K = 60;
export const DEFAULT_MIN_SIMILARITY = 0.30;
export const DEFAULT_MIN_RRF_SCORE = 0.012;

export function fuseRankedResults({
  vectorResults = [],
  keywordResults = [],
  rrfK = DEFAULT_RRF_K,
  limit = DEFAULT_FINAL_RESULTS,
  minRrfScore = DEFAULT_MIN_RRF_SCORE,
}) {
  const merged = new Map();

  vectorResults.forEach((row, index) => {
    const rank = index + 1;
    const score = 1 / (rrfK + rank);
    merged.set(row.id, {
      ...row,
      vectorRank: rank,
      keywordRank: null,
      similarity: typeof row.similarity === 'number' ? row.similarity : null,
      keywordScore: null,
      rrfScore: score,
    });
  });

  keywordResults.forEach((row, index) => {
    const rank = index + 1;
    const score = 1 / (rrfK + rank);
    const existing = merged.get(row.id);
    if (existing) {
      existing.keywordRank = rank;
      existing.keywordScore = typeof row.rank === 'number' ? row.rank : null;
      existing.rrfScore += score;
    } else {
      merged.set(row.id, {
        ...row,
        vectorRank: null,
        keywordRank: rank,
        similarity: null,
        keywordScore: typeof row.rank === 'number' ? row.rank : null,
        rrfScore: score,
      });
    }
  });

  return Array.from(merged.values())
    .filter((item) => item.rrfScore >= minRrfScore)
    .sort((a, b) => {
      if (b.rrfScore !== a.rrfScore) return b.rrfScore - a.rrfScore;
      return (a.chunk_index ?? 0) - (b.chunk_index ?? 0);
    })
    .slice(0, limit);
}

export function createHybridSearchService({
  getClient = () => getSupabase(),
  embeddingService = defaultEmbeddingService,
} = {}) {
  function requireClient() {
    try {
      return getClient();
    } catch {
      throw new KnowledgeError('Database service is not configured on the server.', {
        status: 503,
        code: 'DATABASE_NOT_CONFIGURED',
      });
    }
  }

  async function verifyProjectScope(supabase, userId, projectId) {
    if (projectId === null || projectId === undefined || projectId === '') {
      return null;
    }
    if (!isValidUuid(projectId)) {
      throw new KnowledgeError('Invalid project identifier.', {
        status: 400,
        code: 'INVALID_PROJECT_ID',
      });
    }
    const { data, error } = await supabase
      .from('projects')
      .select('id')
      .eq('id', projectId.trim())
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      throw new KnowledgeError('Unable to verify project ownership.', {
        status: 500,
        code: 'DATABASE_ERROR',
      });
    }
    if (!data) {
      throw new KnowledgeError('Project not found.', {
        status: 404,
        code: 'PROJECT_NOT_FOUND',
      });
    }
    return data.id;
  }

  async function search({
    userId,
    projectId = null,
    query,
    vectorCandidates = DEFAULT_VECTOR_CANDIDATES,
    keywordCandidates = DEFAULT_KEYWORD_CANDIDATES,
    limit = DEFAULT_FINAL_RESULTS,
    minSimilarity = DEFAULT_MIN_SIMILARITY,
    minRrfScore = DEFAULT_MIN_RRF_SCORE,
    rrfK = DEFAULT_RRF_K,
  }) {
    const cleanedQuery = typeof query === 'string' ? query.trim() : '';
    if (!cleanedQuery) {
      return { results: [], query: '', mode: 'none' };
    }

    const supabase = requireClient();
    const scopedProjectId = await verifyProjectScope(supabase, userId, projectId);

    const safeLimit = Math.min(Math.max(1, Number(limit) || DEFAULT_FINAL_RESULTS), 20);
    const embedStatus = embeddingService.getStatus();

    const [vectorOutcome, keywordOutcome] = await Promise.all([
      (async () => {
        if (!embedStatus.configured) return [];
        try {
          const embedded = await embeddingService.embedQuery(cleanedQuery);
          const { data, error } = await supabase.rpc('match_knowledge_chunks', {
            p_user_id: userId,
            p_project_id: scopedProjectId,
            p_query_embedding: formatPgVector(embedded.vector),
            p_embedding_model: embedded.model,
            p_embedding_dimensions: embedded.dimensions,
            p_match_count: vectorCandidates,
            p_min_similarity: minSimilarity,
          });
          if (error) return [];
          return Array.isArray(data) ? data : [];
        } catch {
          return [];
        }
      })(),
      (async () => {
        try {
          const { data, error } = await supabase.rpc('search_knowledge_chunks_keyword', {
            p_user_id: userId,
            p_project_id: scopedProjectId,
            p_query: cleanedQuery,
            p_match_count: keywordCandidates,
          });
          if (error) return [];
          return Array.isArray(data) ? data : [];
        } catch {
          return [];
        }
      })(),
    ]);

    const ranked = fuseRankedResults({
      vectorResults: vectorOutcome,
      keywordResults: keywordOutcome,
      rrfK,
      limit: safeLimit,
      minRrfScore,
    });

    return {
      results: ranked,
      query: cleanedQuery,
      projectId: scopedProjectId,
      mode:
        vectorOutcome.length > 0 && keywordOutcome.length > 0
          ? 'hybrid'
          : vectorOutcome.length > 0
            ? 'semantic'
            : keywordOutcome.length > 0
              ? 'keyword'
              : 'none',
    };
  }

  return {
    search,
  };
}

export const defaultHybridSearchService = createHybridSearchService();
