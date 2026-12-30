// Shared constants, validators, and entity-matching / duplicate detection helpers for Phase 10.

export const EVENT_TYPES = [
  'character_event',
  'plot_development',
  'conflict',
  'discovery',
  'death',
  'relationship_change',
  'historical',
  'other',
];

export const DATE_PRECISIONS = ['confirmed', 'approximate', 'relative', 'unknown'];
export const EVENT_STATUSES = ['confirmed', 'draft', 'flashback', 'alternate'];
export const RELATIONSHIP_STATUSES = ['current', 'past', 'evolving', 'strained', 'severed'];
export const FACT_CATEGORIES = [
  'world_rule',
  'character_ability',
  'historical_detail',
  'geography',
  'technology_limitation',
  'cultural_rule',
  'continuity_detail',
  'other',
];
export const FACT_SUBJECT_TYPES = ['project', 'character', 'location', 'event', 'relationship'];
export const FACT_STATUSES = ['approved', 'candidate', 'rejected', 'superseded'];
export const FACT_EVIDENCE_TYPES = [
  'user_stated',
  'user_confirmed',
  'source_extracted',
  'ai_inference',
];
export const CONTINUITY_REVIEW_STATUSES = ['open', 'resolved', 'intentional', 'dismissed'];
export const CANDIDATE_ENTITY_TYPES = ['character', 'relationship', 'event', 'location', 'fact'];

export class StoryError extends Error {
  constructor(message, { status = 400, code = 'STORY_ERROR' } = {}) {
    super(message);
    this.name = 'StoryError';
    this.status = status;
    this.code = code;
  }
}

export function isValidUuid(value) {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.trim())
  );
}

export function cleanString(value, maxLen = 2000) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function cleanAliases(raw) {
  if (!raw) return [];
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(',')
      : [];
  const seen = new Set();
  const result = [];
  for (const item of list) {
    const cleaned = cleanString(item, 100);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(cleaned);
    }
  }
  return result.slice(0, 20);
}

// ============================================================================
// Duplicate detection & entity matching (never auto-merges; surfaces warnings)
// ============================================================================

const LOCATION_ABBREVIATIONS = {
  st: 'saint',
  mt: 'mount',
  ft: 'fort',
  ave: 'avenue',
  blvd: 'boulevard',
  rd: 'road',
  str: 'street',
  sq: 'square',
  hosp: 'hospital',
  univ: 'university',
  dept: 'department',
};

const NICKNAME_GROUPS = [
  ['daniel', 'dan', 'danny'],
  ['william', 'will', 'bill', 'billy', 'liam'],
  ['robert', 'rob', 'bob', 'bobby'],
  ['elizabeth', 'liz', 'beth', 'eliza', 'ellie'],
  ['katherine', 'kate', 'katie', 'kathy', 'cat'],
  ['alexander', 'alex', 'xander', 'sasha'],
  ['benjamin', 'ben', 'benny'],
  ['christopher', 'chris'],
  ['jonathan', 'jon', 'johnny', 'nathan'],
  ['michael', 'mike', 'mikey'],
  ['nicholas', 'nick', 'nicky'],
  ['thomas', 'tom', 'tommy'],
  ['richard', 'rick', 'rich', 'dick'],
  ['sam', 'samuel', 'samantha', 'sammy'],
  ['elena', 'lena', 'ellie'],
];

const NICKNAME_CANON = new Map();
for (const group of NICKNAME_GROUPS) {
  const canonical = group[0];
  for (const variant of group) {
    NICKNAME_CANON.set(variant, canonical);
  }
}

export function canonicalizeLocationName(name) {
  const tokens = String(name || '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((t) => LOCATION_ABBREVIATIONS[t] || t);
  return tokens.join(' ');
}

function canonicalizePersonTokens(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((t) => NICKNAME_CANON.get(t) || t);
}

// Identifies possible duplicate characters via exact match, alias match, or nickname + surname match.
// Never merges automatically; returns structured match info for owner confirmation.
export function findDuplicateCharacter(candidateName, existingCharacters = [], candidateAliases = []) {
  const candNorm = String(candidateName || '').trim().toLowerCase();
  if (!candNorm) return null;

  const candTokens = canonicalizePersonTokens(candidateName);
  const candAliasSet = new Set([candNorm, ...candidateAliases.map((a) => a.toLowerCase())]);

  for (const existing of existingCharacters) {
    if (!existing?.name) continue;
    const existNorm = existing.name.trim().toLowerCase();
    const existAliases = Array.isArray(existing.aliases)
      ? existing.aliases.map((a) => String(a).trim().toLowerCase())
      : [];

    // 1. Exact name match
    if (existNorm === candNorm) {
      return {
        matchedId: existing.id,
        matchedName: existing.name,
        matchType: 'exact_name',
        reason: `Exact name match with existing character "${existing.name}".`,
      };
    }

    // 2. Alias match (either direction)
    if (existAliases.includes(candNorm) || candAliasSet.has(existNorm)) {
      return {
        matchedId: existing.id,
        matchedName: existing.name,
        matchType: 'alias_match',
        reason: `Matches an alias of existing character "${existing.name}".`,
      };
    }

    // 3. Nickname / canonical token match (e.g., "Daniel Reyes" <-> "Danny Reyes")
    const existTokens = canonicalizePersonTokens(existing.name);
    if (
      candTokens.length >= 2 &&
      existTokens.length >= 2 &&
      candTokens[0] === existTokens[0] &&
      candTokens[candTokens.length - 1] === existTokens[existTokens.length - 1]
    ) {
      return {
        matchedId: existing.id,
        matchedName: existing.name,
        matchType: 'nickname_match',
        reason: `"${candidateName}" may be a nickname or variant of existing character "${existing.name}". Confirm whether to merge as an alias or keep separate.`,
      };
    }
  }

  return null;
}

// Identifies possible duplicate locations via canonicalized abbreviation matching
// (e.g., "St. Mary's Hospital" <-> "Saint Mary's Hospital").
export function findDuplicateLocation(candidateName, existingLocations = []) {
  const candCanon = canonicalizeLocationName(candidateName);
  if (!candCanon) return null;

  for (const existing of existingLocations) {
    if (!existing?.name) continue;
    const existCanon = canonicalizeLocationName(existing.name);
    if (candCanon === existCanon) {
      const isExact = existing.name.trim().toLowerCase() === String(candidateName).trim().toLowerCase();
      return {
        matchedId: existing.id,
        matchedName: existing.name,
        matchType: isExact ? 'exact_name' : 'canonical_variant',
        reason: isExact
          ? `Exact match with existing location "${existing.name}".`
          : `"${candidateName}" appears to be a spelling/abbreviation variant of existing location "${existing.name}". Confirm before creating a duplicate.`,
      };
    }
  }

  return null;
}
