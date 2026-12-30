// Deterministic semantic-overlap deduplication and conflict detection for Phase 8.
// Never silently merges or overwrites existing approved memories; instead returns
// structured duplicate/conflict flags so the owner can review, supersede, or retain.

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'onto', 'over',
  'under', 'about', 'after', 'before', 'their', 'there', 'these', 'those',
  'have', 'has', 'had', 'were', 'was', 'are', 'been', 'being', 'will', 'would',
  'should', 'could', 'when', 'where', 'what', 'which', 'who', 'whom', 'whose',
  'user', 'character', 'story', 'project', 'written', 'answers', 'responses',
]);

// Light synonym canonicalization for common preference/writing/continuity phrases.
const SYNONYM_MAP = {
  likes: 'prefer',
  like: 'prefer',
  prefers: 'prefer',
  preferred: 'prefer',
  preferring: 'prefer',
  favor: 'prefer',
  favors: 'prefer',
  wants: 'prefer',
  basic: 'simple',
  plain: 'simple',
  clear: 'simple',
  concise: 'brief',
  short: 'brief',
  older: 'elder',
  younger: 'junior',
  avoid: 'dislike',
  avoids: 'dislike',
  dislikes: 'dislike',
  hates: 'dislike',
  never: 'not',
  dont: 'not',
  doesnt: 'not',
  didnt: 'not',
  cannot: 'not',
  cant: 'not',
};

const NEGATION_TOKENS = new Set([
  'not', 'no', 'never', 'none', 'without', 'dislike', 'avoid', 'avoids', 'forbid', 'forbids',
]);

export function tokenizeForComparison(text) {
  if (typeof text !== 'string') return [];
  const rawTokens = text
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);

  const normalized = [];
  for (const token of rawTokens) {
    const mapped = SYNONYM_MAP[token] || token;
    if (STOP_WORDS.has(mapped)) continue;
    normalized.push(mapped);
  }
  return normalized;
}

export function extractNumbers(text) {
  if (typeof text !== 'string') return [];
  const matches = text.match(/\b\d+(?:\.\d+)?\b/g);
  return matches ? [...new Set(matches)] : [];
}

export function hasNegationPolarity(text) {
  if (typeof text !== 'string') return false;
  const raw = text
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  return raw.some((t) => NEGATION_TOKENS.has(SYNONYM_MAP[t] || t));
}

export function computeSimilarity(textA, textB) {
  const normA = String(textA || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const normB = String(textB || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;

  const setA = new Set(tokenizeForComparison(normA));
  const setB = new Set(tokenizeForComparison(normB));
  if (setA.size === 0 || setB.size === 0) return 0;

  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection += 1;
  }

  const union = setA.size + setB.size - intersection;
  const jaccard = union > 0 ? intersection / union : 0;
  const dice = (2 * intersection) / (setA.size + setB.size);
  const containment = intersection / Math.min(setA.size, setB.size);

  // Blend Dice and containment so concise paraphrases register accurately
  return Number(Math.max(jaccard, dice * 0.75 + containment * 0.25).toFixed(3));
}

function stripNumbersAndNegations(tokens) {
  return tokens.filter((t) => !/^\d+(?:\.\d+)?$/.test(t) && !NEGATION_TOKENS.has(t));
}

function computeTopicOverlap(textA, textB) {
  const a = new Set(stripNumbersAndNegations(tokenizeForComparison(textA)));
  const b = new Set(stripNumbersAndNegations(tokenizeForComparison(textB)));
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const t of a) {
    if (b.has(t)) shared += 1;
  }
  return shared / Math.min(a.size, b.size);
}

// Analyzes a candidate memory against existing memories in the SAME scope.
// Returns { isDuplicate, duplicateMatch, hasConflict, conflictMatch }.
export function analyzeCandidateAgainstExisting(
  candidate,
  existingMemories = [],
  { duplicateThreshold = 0.62 } = {},
) {
  const candidateContent = String(candidate?.content || '').trim();
  const candidateNumbers = extractNumbers(candidateContent);
  const candidateNeg = hasNegationPolarity(candidateContent);

  let bestDuplicate = null;
  let bestConflict = null;

  for (const existing of existingMemories) {
    if (!existing || !existing.content) continue;
    if (existing.status === 'rejected' || existing.status === 'superseded') continue;

    // Only compare within the same scope & project
    if (existing.scope_type !== candidate.scopeType) continue;
    if ((existing.project_id ?? null) !== (candidate.projectId ?? null)) continue;

    const existingContent = String(existing.content).trim();
    const existingNumbers = extractNumbers(existingContent);
    const existingNeg = hasNegationPolarity(existingContent);

    const topicOverlap = computeTopicOverlap(candidateContent, existingContent);
    const similarity = computeSimilarity(candidateContent, existingContent);

    // 1. Check for numeric contradiction on the same topic (e.g., "25 years old" vs "27 years old")
    const numbersDiffer =
      candidateNumbers.length > 0 &&
      existingNumbers.length > 0 &&
      candidateNumbers.join(',') !== existingNumbers.join(',');

    if (numbersDiffer && topicOverlap >= 0.5 && existing.status === 'approved') {
      if (!bestConflict || topicOverlap > bestConflict.topicOverlap) {
        bestConflict = {
          conflictingMemoryId: existing.id,
          conflictingContent: existingContent,
          topicOverlap: Number(topicOverlap.toFixed(3)),
          reason: `Numeric detail differs from an existing approved memory (${existingNumbers.join(', ')} vs ${candidateNumbers.join(', ')}). Review whether this is a correction or a change over time.`,
        };
      }
      continue;
    }

    // 2. Check for polarity / negation contradiction on the same topic
    if (candidateNeg !== existingNeg && topicOverlap >= 0.55 && existing.status === 'approved') {
      if (!bestConflict || topicOverlap > bestConflict.topicOverlap) {
        bestConflict = {
          conflictingMemoryId: existing.id,
          conflictingContent: existingContent,
          topicOverlap: Number(topicOverlap.toFixed(3)),
          reason:
            'Polarity appears to conflict with an existing approved memory. Review whether to supersede or retain the existing memory.',
        };
      }
      continue;
    }

    // 3. Check for duplicate / near-duplicate
    if (similarity >= duplicateThreshold) {
      if (!bestDuplicate || similarity > bestDuplicate.similarity) {
        bestDuplicate = {
          matchedMemoryId: existing.id,
          matchedContent: existingContent,
          matchedStatus: existing.status,
          similarity,
        };
      }
    }
  }

  return {
    isDuplicate: Boolean(bestDuplicate),
    duplicateMatch: bestDuplicate,
    hasConflict: Boolean(bestConflict),
    conflictMatch: bestConflict,
  };
}
