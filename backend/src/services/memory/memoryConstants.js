// Shared constants, validation, and secret/PII safety guards for Phase 8 Persistent Memory.

export const MEMORY_SCOPES = ['global', 'project'];
export const MEMORY_STATUSES = ['candidate', 'approved', 'rejected', 'superseded'];
export const MEMORY_TYPES = ['fact', 'preference', 'decision', 'rule', 'continuity', 'instruction'];
export const EVIDENCE_TYPES = ['user_stated', 'user_confirmed', 'ai_inference'];
export const MEMORY_SOURCE_TYPES = ['conversation', 'manual', 'document', 'chapter'];
export const MEMORY_HISTORY_ACTIONS = [
  'created',
  'approved',
  'edited',
  'rejected',
  'superseded',
  'restored',
];

export const MEMORY_CATEGORIES = [
  'user_preferences',
  'writing_preferences',
  'project_information',
  'character_information',
  'story_continuity',
  'important_decisions',
  'recurring_instructions',
  'general_facts',
];

export const MEMORY_CATEGORY_LABELS = {
  user_preferences: 'User Preferences',
  writing_preferences: 'Writing Preferences',
  project_information: 'Project Information',
  character_information: 'Character Information',
  story_continuity: 'Story Continuity',
  important_decisions: 'Important Decisions',
  recurring_instructions: 'Recurring Instructions',
  general_facts: 'General Facts',
};

export const MAX_MEMORY_CONTENT_LENGTH = 2000;
export const MAX_SOURCE_EXCERPT_LENGTH = 1000;
export const MAX_SOURCE_SUMMARY_LENGTH = 300;

export class MemoryError extends Error {
  constructor(message, { status = 400, code = 'MEMORY_ERROR' } = {}) {
    super(message);
    this.name = 'MemoryError';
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

// Rejects obvious credentials, API keys, tokens, private keys, or sensitive payment/ID strings
// so secrets are never persisted in the memory database.
const SENSITIVE_PATTERNS = [
  /\bsk-[A-Za-z0-9_-]{16,}\b/, // OpenAI-style secret keys
  /\bAIza[0-9A-Za-z_-]{20,}\b/, // Google API keys
  /\bghp_[0-9A-Za-z]{20,}\b/, // GitHub PATs
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/, // JWTs
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/i,
  /\bBearer\s+[A-Za-z0-9._-]{20,}\b/i,
  /\b(password|passwd|api[_\s-]?key|secret[_\s-]?key|access[_\s-]?token|service[_\s-]?role[_\s-]?key)\s*[:=]\s*\S{6,}/i,
  /\b\d{3}-\d{2}-\d{4}\b/, // SSN pattern
];

export function containsSensitiveSecret(text) {
  if (typeof text !== 'string' || !text.trim()) return false;
  return SENSITIVE_PATTERNS.some((pattern) => pattern.test(text));
}

export function normalizeMemoryCategory(value, fallback = 'general_facts') {
  if (typeof value !== 'string') return fallback;
  const normalized = value.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (MEMORY_CATEGORIES.includes(normalized)) return normalized;

  // Map friendly Phase 1 UI labels cleanly if supplied
  const aliases = {
    writing_style: 'writing_preferences',
    preferences: 'user_preferences',
    character_canon: 'character_information',
    worldbuilding: 'project_information',
    general: 'general_facts',
  };
  return aliases[normalized] || fallback;
}

export function validateMemoryContent(content) {
  if (typeof content !== 'string' || !content.trim()) {
    throw new MemoryError('Memory content is required.', {
      status: 400,
      code: 'INVALID_MEMORY_CONTENT',
    });
  }
  const trimmed = content.trim();
  if (trimmed.length > MAX_MEMORY_CONTENT_LENGTH) {
    throw new MemoryError(
      `Memory content cannot exceed ${MAX_MEMORY_CONTENT_LENGTH} characters.`,
      { status: 400, code: 'MEMORY_CONTENT_TOO_LONG' },
    );
  }
  if (containsSensitiveSecret(trimmed)) {
    throw new MemoryError(
      'Memory content appears to contain a password, API key, token, or sensitive credential and cannot be stored.',
      { status: 400, code: 'SENSITIVE_CONTENT_REJECTED' },
    );
  }
  return trimmed;
}

export function validateScopeAndProject({ scopeType, projectId }) {
  const normalizedScope =
    typeof scopeType === 'string' && scopeType.trim()
      ? scopeType.trim().toLowerCase()
      : projectId
        ? 'project'
        : 'global';

  if (!MEMORY_SCOPES.includes(normalizedScope)) {
    throw new MemoryError('Scope must be either "global" or "project".', {
      status: 400,
      code: 'INVALID_SCOPE',
    });
  }

  if (normalizedScope === 'global') {
    return { scopeType: 'global', projectId: null };
  }

  if (!isValidUuid(projectId)) {
    throw new MemoryError('A valid projectId is required for project-scoped memories.', {
      status: 400,
      code: 'INVALID_PROJECT_ID',
    });
  }

  return { scopeType: 'project', projectId: projectId.trim() };
}

export function clampConfidence(value, fallback = 0.8) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(1, Number(num.toFixed(2))));
}

export function clampImportance(value, fallback = 3) {
  const num = Number.parseInt(value, 10);
  if (Number.isNaN(num)) return fallback;
  return Math.max(1, Math.min(5, num));
}
