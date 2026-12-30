// Google Gemini provider adapter using the official `@google/genai` SDK
// (ai.models.generateContent and ai.models.generateContentStream).
import { GoogleGenAI } from '@google/genai';
import { AiServiceError, normalizeProviderError } from '../errors.js';

export function createGeminiAdapter({ apiKey, clientFactory } = {}) {
  const getClient = () => {
    if (!apiKey) {
      throw new AiServiceError(
        'Google Gemini is not configured on the server. Set GEMINI_API_KEY in backend/.env.',
        { status: 503, code: 'PROVIDER_NOT_CONFIGURED', retryable: false },
      );
    }
    if (clientFactory) {
      return clientFactory({ apiKey });
    }
    return new GoogleGenAI({ apiKey });
  };

  function buildRequestParams({ model, messages, systemInstruction, generationConfig = {}, signal }) {
    const contents = messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

    const config = {
      systemInstruction,
    };

    if (typeof generationConfig.temperature === 'number') {
      config.temperature = generationConfig.temperature;
    }
    if (typeof generationConfig.maxOutputTokens === 'number') {
      config.maxOutputTokens = generationConfig.maxOutputTokens;
    }
    if (signal) {
      config.abortSignal = signal;
    }

    return {
      model: model.providerModelId,
      contents,
      config,
    };
  }

  return {
    id: 'gemini',
    name: 'Google Gemini',

    async generate({ model, messages, systemInstruction, generationConfig, signal }) {
      try {
        const ai = getClient();
        const params = buildRequestParams({
          model,
          messages,
          systemInstruction,
          generationConfig,
          signal,
        });

        const response = await ai.models.generateContent(params);
        const meta = response.usageMetadata;
        return {
          text: response.text ?? '',
          usage: meta
            ? {
                inputTokens: meta.promptTokenCount ?? null,
                outputTokens: meta.candidatesTokenCount ?? null,
                totalTokens: meta.totalTokenCount ?? null,
              }
            : null,
        };
      } catch (err) {
        throw normalizeProviderError(err, 'Google Gemini');
      }
    },

    async stream({ model, messages, systemInstruction, generationConfig, signal, onDelta }) {
      try {
        const ai = getClient();
        const params = buildRequestParams({
          model,
          messages,
          systemInstruction,
          generationConfig,
          signal,
        });

        const responseStream = await ai.models.generateContentStream(params);
        let fullText = '';
        let usage = null;

        for await (const chunk of responseStream) {
          if (signal?.aborted) {
            break;
          }
          const delta = typeof chunk?.text === 'string' ? chunk.text : '';
          if (delta) {
            fullText += delta;
            onDelta(delta);
          }
          if (chunk?.usageMetadata) {
            const meta = chunk.usageMetadata;
            usage = {
              inputTokens: meta.promptTokenCount ?? null,
              outputTokens: meta.candidatesTokenCount ?? null,
              totalTokens: meta.totalTokenCount ?? null,
            };
          }
        }

        return { text: fullText, usage };
      } catch (err) {
        throw normalizeProviderError(err, 'Google Gemini');
      }
    },
  };
}
