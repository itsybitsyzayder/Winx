// Centralized model registry for Winx.
// Only verified official provider model IDs and context windows are listed here.
// Availability is computed dynamically from backend environment configuration.
import { env } from '../../config/env.js';

export const PROVIDERS = Object.freeze({
  openai: {
    id: 'openai',
    name: 'OpenAI',
    envVar: 'OPENAI_API_KEY',
  },
  gemini: {
    id: 'gemini',
    name: 'Google Gemini',
    envVar: 'GEMINI_API_KEY',
  },
});

export const MODEL_CATALOG = Object.freeze([
  Object.freeze({
    id: 'openai:gpt-4o',
    provider: 'openai',
    providerModelId: 'gpt-4o',
    displayName: 'GPT-4o',
    contextWindow: 128_000,
    maxOutputTokens: 16_384,
    supportsStreaming: true,
    capabilities: Object.freeze({
      chat: true,
      streaming: true,
      temperature: true,
      maxOutputTokens: true,
    }),
  }),
  Object.freeze({
    id: 'openai:gpt-4o-mini',
    provider: 'openai',
    providerModelId: 'gpt-4o-mini',
    displayName: 'GPT-4o mini',
    contextWindow: 128_000,
    maxOutputTokens: 16_384,
    supportsStreaming: true,
    capabilities: Object.freeze({
      chat: true,
      streaming: true,
      temperature: true,
      maxOutputTokens: true,
    }),
  }),
  Object.freeze({
    id: 'gemini:gemini-3.5-flash-lite',
    provider: 'gemini',
    providerModelId: 'gemini-3.5-flash-lite',
    displayName: 'Gemini 3.5 Flash Lite',
    contextWindow: 1_048_576,
    maxOutputTokens: 65_536,
    supportsStreaming: true,
    capabilities: Object.freeze({
      chat: true,
      streaming: true,
      temperature: true,
      maxOutputTokens: true,
    }),
  }),
  Object.freeze({
    id: 'gemini:gemini-3.5-flash',
    provider: 'gemini',
    providerModelId: 'gemini-3.5-flash',
    displayName: 'Gemini 3.5 Flash',
    contextWindow: 1_048_576,
    maxOutputTokens: 65_536,
    supportsStreaming: true,
    capabilities: Object.freeze({
      chat: true,
      streaming: true,
      temperature: true,
      maxOutputTokens: true,
    }),
  }),
]);

export function getProviderConfigStatus(config = env) {
  return {
    openai: {
      id: PROVIDERS.openai.id,
      name: PROVIDERS.openai.name,
      configured: Boolean(config.openaiApiKey),
      envVar: PROVIDERS.openai.envVar,
    },
    gemini: {
      id: PROVIDERS.gemini.id,
      name: PROVIDERS.gemini.name,
      configured: Boolean(config.geminiApiKey),
      envVar: PROVIDERS.gemini.envVar,
    },
  };
}

export function isProviderConfigured(providerId, config = env) {
  const status = getProviderConfigStatus(config);
  return Boolean(status[providerId]?.configured);
}

export function formatPublicModel(model, config = env) {
  const available = isProviderConfigured(model.provider, config);
  return {
    id: model.id,
    provider: model.provider,
    providerName: PROVIDERS[model.provider]?.name ?? model.provider,
    providerModelId: model.providerModelId,
    displayName: model.displayName,
    contextWindow: model.contextWindow,
    maxOutputTokens: model.maxOutputTokens,
    supportsStreaming: model.supportsStreaming,
    capabilities: { ...model.capabilities },
    available,
  };
}

// Returns ONLY models whose provider credentials are configured and usable.
export function getAvailableModels(config = env) {
  return MODEL_CATALOG.filter((m) => isProviderConfigured(m.provider, config)).map((m) =>
    formatPublicModel(m, config),
  );
}

export function getModelById(modelId) {
  if (typeof modelId !== 'string' || !modelId.trim()) return null;
  const trimmed = modelId.trim();
  return MODEL_CATALOG.find((m) => m.id === trimmed) ?? null;
}
