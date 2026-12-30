// Shared constants, allowed values, and validators for Phase 9 Personalization & Global Instructions.

export const RESPONSE_LENGTHS = ['concise', 'balanced', 'detailed'];
export const COMMUNICATION_STYLES = [
  'casual',
  'professional',
  'conversational',
  'academic',
  'friendly',
];
export const RESPONSE_TONES = ['neutral', 'friendly', 'formal', 'encouraging', 'direct'];
export const FORMATTING_PREFERENCES = [
  'paragraphs',
  'structured',
  'minimal',
  'detailed_structured',
];
export const EXPLANATION_DETAILS = ['simple', 'moderate', 'advanced'];
export const TECHNICAL_LANGUAGE_PREFERENCES = ['avoid', 'appropriate', 'prefer_technical'];

export const MAX_PREFERRED_LANGUAGE_LENGTH = 60;
export const MAX_GLOBAL_INSTRUCTIONS_LENGTH = 8000;

export const DEFAULT_PERSONALIZATION_SETTINGS = {
  preferred_language: null,
  response_length: null,
  communication_style: null,
  response_tone: null,
  formatting_preference: null,
  explanation_detail: null,
  technical_language_preference: null,
  metadata: {},
};

export const DEFAULT_GLOBAL_INSTRUCTIONS = {
  instructions: '',
  is_enabled: true,
  metadata: {},
};

export class PersonalizationError extends Error {
  constructor(message, { status = 400, code = 'PERSONALIZATION_ERROR' } = {}) {
    super(message);
    this.name = 'PersonalizationError';
    this.status = status;
    this.code = code;
  }
}

function validateEnumOrNull(value, allowed, fieldName) {
  if (value === null || value === '') return null;
  if (typeof value !== 'string') {
    throw new PersonalizationError(`${fieldName} must be a string or null.`, {
      status: 400,
      code: 'INVALID_PREFERENCE_VALUE',
    });
  }
  const normalized = value.trim().toLowerCase();
  if (!normalized) return null;
  if (!allowed.includes(normalized)) {
    throw new PersonalizationError(
      `Invalid ${fieldName} "${value}". Allowed values: ${allowed.join(', ')}.`,
      { status: 400, code: 'INVALID_PREFERENCE_VALUE' },
    );
  }
  return normalized;
}

export function validatePreferredLanguage(value) {
  if (value === null || value === '') return null;
  if (typeof value !== 'string') {
    throw new PersonalizationError('preferredLanguage must be a string or null.', {
      status: 400,
      code: 'INVALID_PREFERENCE_VALUE',
    });
  }
  // Reject control characters / newlines before whitespace normalization
  if (/[\r\n\t\x00-\x1f]/.test(value)) {
    throw new PersonalizationError('Preferred language contains invalid control characters.', {
      status: 400,
      code: 'INVALID_PREFERENCE_VALUE',
    });
  }
  const cleaned = value.replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;
  if (cleaned.length > MAX_PREFERRED_LANGUAGE_LENGTH) {
    throw new PersonalizationError(
      `Preferred language cannot exceed ${MAX_PREFERRED_LANGUAGE_LENGTH} characters.`,
      { status: 400, code: 'LANGUAGE_TOO_LONG' },
    );
  }
  return cleaned;
}

export function validatePersonalizationUpdates(raw = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new PersonalizationError('Personalization update payload must be an object.', {
      status: 400,
      code: 'INVALID_PAYLOAD',
    });
  }

  const patch = {};
  const mapField = (camel, snake, validator) => {
    const hasCamel = Object.prototype.hasOwnProperty.call(raw, camel);
    const hasSnake = Object.prototype.hasOwnProperty.call(raw, snake);
    if (hasCamel || hasSnake) {
      const val = hasCamel ? raw[camel] : raw[snake];
      patch[snake] = validator(val);
    }
  };

  mapField('preferredLanguage', 'preferred_language', validatePreferredLanguage);
  mapField('responseLength', 'response_length', (v) =>
    validateEnumOrNull(v, RESPONSE_LENGTHS, 'responseLength'),
  );
  mapField('communicationStyle', 'communication_style', (v) =>
    validateEnumOrNull(v, COMMUNICATION_STYLES, 'communicationStyle'),
  );
  mapField('responseTone', 'response_tone', (v) =>
    validateEnumOrNull(v, RESPONSE_TONES, 'responseTone'),
  );
  mapField('formattingPreference', 'formatting_preference', (v) =>
    validateEnumOrNull(v, FORMATTING_PREFERENCES, 'formattingPreference'),
  );
  mapField('explanationDetail', 'explanation_detail', (v) =>
    validateEnumOrNull(v, EXPLANATION_DETAILS, 'explanationDetail'),
  );
  mapField('technicalLanguagePreference', 'technical_language_preference', (v) =>
    validateEnumOrNull(v, TECHNICAL_LANGUAGE_PREFERENCES, 'technicalLanguagePreference'),
  );

  if (Object.prototype.hasOwnProperty.call(raw, 'metadata')) {
    if (raw.metadata !== null && (typeof raw.metadata !== 'object' || Array.isArray(raw.metadata))) {
      throw new PersonalizationError('metadata must be a JSON object.', {
        status: 400,
        code: 'INVALID_METADATA',
      });
    }
    patch.metadata = raw.metadata ?? {};
  }

  if (Object.keys(patch).length === 0) {
    throw new PersonalizationError('At least one valid personalization field is required.', {
      status: 400,
      code: 'EMPTY_UPDATE',
    });
  }

  return patch;
}

export function validateGlobalInstructionsText(rawText) {
  if (rawText === null || rawText === undefined) return '';
  if (typeof rawText !== 'string') {
    throw new PersonalizationError('Global custom instructions must be a string.', {
      status: 400,
      code: 'INVALID_INSTRUCTIONS',
    });
  }
  const trimmed = rawText.trim();
  if (trimmed.length > MAX_GLOBAL_INSTRUCTIONS_LENGTH) {
    throw new PersonalizationError(
      `Global custom instructions cannot exceed ${MAX_GLOBAL_INSTRUCTIONS_LENGTH.toLocaleString()} characters.`,
      { status: 400, code: 'INSTRUCTIONS_TOO_LONG' },
    );
  }
  return trimmed;
}
