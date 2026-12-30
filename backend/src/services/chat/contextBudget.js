// Message validation and conservative context-budget safeguards for Phase 3.
// - Only 'user' and 'assistant' roles are accepted from the client (never 'system').
// - The latest user message is always preserved and never silently truncated.
// - Older turns are trimmed cleanly from the beginning when approaching the model's budget.
import { AiServiceError } from '../ai/errors.js';

export const ALLOWED_ROLES = new Set(['user', 'assistant']);
export const MAX_MESSAGES = 60;
export const MAX_SINGLE_MESSAGE_CHARS = 60_000;
export const MAX_TOTAL_CHARS = 250_000;
const CONSERVATIVE_CHARS_PER_TOKEN = 3.5;
const FALLBACK_CONTEXT_TOKENS = 16_000;
const DEFAULT_RESERVED_OUTPUT_TOKENS = 2_048;

export function estimateTokens(text) {
  if (!text) return 0;
  return Math.ceil(text.length / CONSERVATIVE_CHARS_PER_TOKEN) + 6;
}

export function validateMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new AiServiceError('Request must include a non-empty messages array.', {
      status: 400,
      code: 'INVALID_MESSAGES',
    });
  }

  if (messages.length > MAX_MESSAGES) {
    throw new AiServiceError(`Too many messages in one request (maximum ${MAX_MESSAGES}).`, {
      status: 400,
      code: 'TOO_MANY_MESSAGES',
    });
  }

  let totalChars = 0;
  const sanitized = messages.map((msg, index) => {
    if (!msg || typeof msg !== 'object') {
      throw new AiServiceError(`Message at index ${index} must be an object.`, {
        status: 400,
        code: 'INVALID_MESSAGE_FORMAT',
      });
    }

    const role = typeof msg.role === 'string' ? msg.role.trim().toLowerCase() : '';
    if (!ALLOWED_ROLES.has(role)) {
      throw new AiServiceError(
        `Invalid message role "${msg.role}" at index ${index}. Only "user" and "assistant" roles are permitted.`,
        { status: 400, code: 'INVALID_MESSAGE_ROLE' },
      );
    }

    if (typeof msg.content !== 'string' || !msg.content.trim()) {
      throw new AiServiceError(`Message at index ${index} must have non-empty text content.`, {
        status: 400,
        code: 'EMPTY_MESSAGE_CONTENT',
      });
    }

    const content = msg.content.trim();
    if (content.length > MAX_SINGLE_MESSAGE_CHARS) {
      throw new AiServiceError(
        `Message at index ${index} exceeds the maximum length of ${MAX_SINGLE_MESSAGE_CHARS.toLocaleString()} characters.`,
        { status: 400, code: 'MESSAGE_TOO_LARGE' },
      );
    }

    totalChars += content.length;
    return { role, content };
  });

  if (totalChars > MAX_TOTAL_CHARS) {
    throw new AiServiceError(
      `Combined conversation payload exceeds the limit of ${MAX_TOTAL_CHARS.toLocaleString()} characters.`,
      { status: 400, code: 'PAYLOAD_TOO_LARGE' },
    );
  }

  if (sanitized[sanitized.length - 1].role !== 'user') {
    throw new AiServiceError('The latest message in the conversation must have role "user".', {
      status: 400,
      code: 'LAST_MESSAGE_NOT_USER',
    });
  }

  return sanitized;
}

export function validateGenerationConfig(rawConfig, model) {
  if (rawConfig === undefined || rawConfig === null) {
    return {};
  }

  if (typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
    throw new AiServiceError('generationConfig must be an object.', {
      status: 400,
      code: 'INVALID_GENERATION_CONFIG',
    });
  }

  const normalized = {};

  if (rawConfig.temperature !== undefined) {
    if (
      typeof rawConfig.temperature !== 'number' ||
      Number.isNaN(rawConfig.temperature) ||
      rawConfig.temperature < 0 ||
      rawConfig.temperature > 2
    ) {
      throw new AiServiceError('temperature must be a number between 0 and 2.', {
        status: 400,
        code: 'INVALID_TEMPERATURE',
      });
    }
    normalized.temperature = rawConfig.temperature;
  }

  if (rawConfig.maxOutputTokens !== undefined) {
    const modelMax = model.maxOutputTokens ?? 4_096;
    if (
      !Number.isInteger(rawConfig.maxOutputTokens) ||
      rawConfig.maxOutputTokens < 1 ||
      rawConfig.maxOutputTokens > modelMax
    ) {
      throw new AiServiceError(
        `maxOutputTokens must be an integer between 1 and ${modelMax.toLocaleString()} for ${model.displayName}.`,
        { status: 400, code: 'INVALID_MAX_OUTPUT_TOKENS' },
      );
    }
    normalized.maxOutputTokens = rawConfig.maxOutputTokens;
  }

  return normalized;
}

export function applyContextBudget({
  messages,
  model,
  systemInstruction = '',
  generationConfig = {},
}) {
  const contextWindow =
    typeof model?.contextWindow === 'number' && model.contextWindow > 0
      ? model.contextWindow
      : FALLBACK_CONTEXT_TOKENS;

  const reservedOutput =
    generationConfig.maxOutputTokens ??
    Math.min(DEFAULT_RESERVED_OUTPUT_TOKENS, Math.floor(contextWindow * 0.25));

  const systemTokens = estimateTokens(systemInstruction);
  const safetyMargin = Math.max(256, Math.floor(contextWindow * 0.05));
  const inputBudgetTokens = contextWindow - reservedOutput - systemTokens - safetyMargin;

  const latestMessage = messages[messages.length - 1];
  const latestTokens = estimateTokens(latestMessage.content);

  if (inputBudgetTokens <= 0 || latestTokens > inputBudgetTokens) {
    throw new AiServiceError(
      `Your message is too large for ${model?.displayName ?? 'the selected model'}'s context budget. Please shorten it and try again.`,
      { status: 400, code: 'CONTEXT_BUDGET_EXCEEDED' },
    );
  }

  const kept = [latestMessage];
  let usedTokens = latestTokens;

  // Walk backwards from second-to-last message, preserving chronological order.
  for (let i = messages.length - 2; i >= 0; i -= 1) {
    const candidate = messages[i];
    const candidateTokens = estimateTokens(candidate.content);
    if (usedTokens + candidateTokens > inputBudgetTokens) {
      break;
    }
    kept.unshift(candidate);
    usedTokens += candidateTokens;
  }

  return {
    messages: kept,
    trimmedCount: messages.length - kept.length,
    estimatedInputTokens: usedTokens + systemTokens,
    contextWindow,
  };
}
