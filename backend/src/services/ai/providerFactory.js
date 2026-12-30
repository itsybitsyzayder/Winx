// Resolves the appropriate provider adapter for a model.
// Adding a new provider requires registering its metadata in modelRegistry.js
// and adding its adapter here — no chat-engine rewrite required.
import { env } from '../../config/env.js';
import { AiServiceError } from './errors.js';
import { createOpenAIAdapter } from './providers/openaiAdapter.js';
import { createGeminiAdapter } from './providers/geminiAdapter.js';

export function createProviderFactory({ config = env, adapterOverrides = {} } = {}) {
  return {
    getProvider(providerId) {
      if (adapterOverrides[providerId]) {
        return adapterOverrides[providerId];
      }

      switch (providerId) {
        case 'openai':
          return createOpenAIAdapter({
            apiKey: config.openaiApiKey,
            timeoutMs: config.aiRequestTimeoutMs,
          });
        case 'gemini':
          return createGeminiAdapter({
            apiKey: config.geminiApiKey,
          });
        default:
          throw new AiServiceError(`Unsupported AI provider: "${providerId}".`, {
            status: 400,
            code: 'UNSUPPORTED_PROVIDER',
            retryable: false,
          });
      }
    },
  };
}

export const defaultProviderFactory = createProviderFactory();
