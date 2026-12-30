// Modular embedding generation service (Phase 7).
// Supports Google Gemini (`@google/genai` gemini-embedding-001 @ 768 dims)
// and OpenAI (`openai` text-embedding-3-small @ 768 dims).
// Validates vector dimensions strictly before storing or querying.
import { GoogleGenAI } from '@google/genai';
import OpenAI from 'openai';
import { env } from '../../config/env.js';
import { AiServiceError, normalizeProviderError } from '../ai/errors.js';

export const DEFAULT_EMBEDDING_DIMENSIONS = 768;
export const EMBEDDING_BATCH_SIZE = 16;

export const SUPPORTED_EMBEDDING_MODELS = Object.freeze({
  gemini: Object.freeze({
    provider: 'gemini',
    defaultModel: 'gemini-embedding-001',
    allowedModels: new Set(['gemini-embedding-001', 'gemini-embedding-2']),
  }),
  openai: Object.freeze({
    provider: 'openai',
    defaultModel: 'text-embedding-3-small',
    allowedModels: new Set(['text-embedding-3-small', 'text-embedding-3-large']),
  }),
});

export function resolveActiveEmbeddingConfig(config = env) {
  let provider = (config.embeddingProvider || '').trim().toLowerCase();

  if (!provider) {
    if (config.geminiApiKey) provider = 'gemini';
    else if (config.openaiApiKey) provider = 'openai';
  }

  if (!provider) {
    return {
      configured: false,
      provider: null,
      model: null,
      dimensions: config.embeddingDimensions || DEFAULT_EMBEDDING_DIMENSIONS,
      reason:
        'No embedding provider is configured. Set GEMINI_API_KEY or OPENAI_API_KEY in backend/.env.',
    };
  }

  const spec = SUPPORTED_EMBEDDING_MODELS[provider];
  if (!spec) {
    return {
      configured: false,
      provider,
      model: null,
      dimensions: config.embeddingDimensions || DEFAULT_EMBEDDING_DIMENSIONS,
      reason: `Unsupported EMBEDDING_PROVIDER "${provider}". Supported: gemini, openai.`,
    };
  }

  const apiKey = provider === 'gemini' ? config.geminiApiKey : config.openaiApiKey;
  if (!apiKey) {
    return {
      configured: false,
      provider,
      model: null,
      dimensions: config.embeddingDimensions || DEFAULT_EMBEDDING_DIMENSIONS,
      reason: `Embedding provider "${provider}" is selected, but its API key is missing in backend/.env.`,
    };
  }

  const model = (config.embeddingModel || '').trim() || spec.defaultModel;
  const dimensions = config.embeddingDimensions || DEFAULT_EMBEDDING_DIMENSIONS;

  return {
    configured: true,
    provider,
    model,
    dimensions,
    apiKey,
    reason: null,
  };
}

export function validateVector(values, expectedDimensions) {
  if (!Array.isArray(values) || values.length !== expectedDimensions) {
    throw new AiServiceError(
      `Embedding provider returned invalid vector dimensions (expected ${expectedDimensions}, got ${
        Array.isArray(values) ? values.length : 'non-array'
      }).`,
      { status: 502, code: 'INVALID_EMBEDDING_DIMENSIONS', retryable: false },
    );
  }
  for (let i = 0; i < values.length; i += 1) {
    if (typeof values[i] !== 'number' || !Number.isFinite(values[i])) {
      throw new AiServiceError('Embedding provider returned non-finite vector values.', {
        status: 502,
        code: 'INVALID_EMBEDDING_VALUES',
        retryable: false,
      });
    }
  }
  return values;
}

export function createEmbeddingService({
  config = env,
  geminiClientFactory,
  openaiClientFactory,
  batchSize = EMBEDDING_BATCH_SIZE,
} = {}) {
  function getActiveConfig() {
    const active = resolveActiveEmbeddingConfig(config);
    if (!active.configured) {
      throw new AiServiceError(active.reason, {
        status: 503,
        code: 'EMBEDDING_NOT_CONFIGURED',
        retryable: false,
      });
    }
    return active;
  }

  async function embedBatchWithGemini(texts, active) {
    const ai = geminiClientFactory
      ? geminiClientFactory({ apiKey: active.apiKey })
      : new GoogleGenAI({ apiKey: active.apiKey });

    const vectors = [];
    for (const text of texts) {
      const response = await ai.models.embedContent({
        model: active.model,
        contents: text,
        config: {
          outputDimensionality: active.dimensions,
        },
      });
      const rawValues = response?.embeddings?.[0]?.values ?? response?.embedding?.values;
      vectors.push(validateVector(rawValues, active.dimensions));
    }
    return vectors;
  }

  async function embedBatchWithOpenAI(texts, active) {
    const client = openaiClientFactory
      ? openaiClientFactory({ apiKey: active.apiKey, timeout: config.aiRequestTimeoutMs })
      : new OpenAI({ apiKey: active.apiKey, timeout: config.aiRequestTimeoutMs });

    const response = await client.embeddings.create({
      model: active.model,
      input: texts,
      dimensions: active.dimensions,
    });

    if (!Array.isArray(response?.data) || response.data.length !== texts.length) {
      throw new AiServiceError('OpenAI embeddings response count mismatch.', {
        status: 502,
        code: 'INVALID_EMBEDDING_RESPONSE',
        retryable: true,
      });
    }

    return response.data.map((item) => validateVector(item?.embedding, active.dimensions));
  }

  async function embedTexts(texts) {
    if (!Array.isArray(texts) || texts.length === 0) {
      return { vectors: [], provider: null, model: null, dimensions: 0 };
    }

    const active = getActiveConfig();
    const allVectors = [];

    try {
      for (let i = 0; i < texts.length; i += batchSize) {
        const batch = texts.slice(i, i + batchSize);
        const batchVectors =
          active.provider === 'gemini'
            ? await embedBatchWithGemini(batch, active)
            : await embedBatchWithOpenAI(batch, active);
        allVectors.push(...batchVectors);
      }
    } catch (err) {
      throw normalizeProviderError(
        err,
        active.provider === 'gemini' ? 'Google Gemini Embeddings' : 'OpenAI Embeddings',
      );
    }

    return {
      vectors: allVectors,
      provider: active.provider,
      model: active.model,
      dimensions: active.dimensions,
    };
  }

  async function embedQuery(queryText) {
    const trimmed = typeof queryText === 'string' ? queryText.trim() : '';
    if (!trimmed) {
      throw new AiServiceError('Query text is required to generate an embedding.', {
        status: 400,
        code: 'EMPTY_QUERY',
      });
    }
    const result = await embedTexts([trimmed]);
    return {
      vector: result.vectors[0],
      provider: result.provider,
      model: result.model,
      dimensions: result.dimensions,
    };
  }

  return {
    getStatus: () => resolveActiveEmbeddingConfig(config),
    embedTexts,
    embedQuery,
  };
}

export const defaultEmbeddingService = createEmbeddingService();
