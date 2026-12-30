// OpenAI provider adapter using the official `openai` Node.js SDK
// and the current Responses API (client.responses.create).
import OpenAI from 'openai';
import { AiServiceError, normalizeProviderError } from '../errors.js';

export function createOpenAIAdapter({ apiKey, timeoutMs = 60_000, clientFactory } = {}) {
  const getClient = () => {
    if (!apiKey) {
      throw new AiServiceError(
        'OpenAI is not configured on the server. Set OPENAI_API_KEY in backend/.env.',
        { status: 503, code: 'PROVIDER_NOT_CONFIGURED', retryable: false },
      );
    }
    if (clientFactory) {
      return clientFactory({ apiKey, timeout: timeoutMs });
    }
    return new OpenAI({ apiKey, timeout: timeoutMs });
  };

  function buildRequestParams({ model, messages, systemInstruction, generationConfig = {}, stream }) {
    const params = {
      model: model.providerModelId,
      instructions: systemInstruction,
      input: messages.map((m) => ({
        role: m.role,
        content: m.content,
      })),
      stream,
    };

    if (typeof generationConfig.temperature === 'number') {
      params.temperature = generationConfig.temperature;
    }
    if (typeof generationConfig.maxOutputTokens === 'number') {
      params.max_output_tokens = generationConfig.maxOutputTokens;
    }

    return params;
  }

  return {
    id: 'openai',
    name: 'OpenAI',

    async generate({ model, messages, systemInstruction, generationConfig, signal }) {
      try {
        const client = getClient();
        const params = buildRequestParams({
          model,
          messages,
          systemInstruction,
          generationConfig,
          stream: false,
        });

        const response = await client.responses.create(params, { signal });
        return {
          text: response.output_text ?? '',
          usage: response.usage
            ? {
                inputTokens: response.usage.input_tokens ?? null,
                outputTokens: response.usage.output_tokens ?? null,
                totalTokens: response.usage.total_tokens ?? null,
              }
            : null,
        };
      } catch (err) {
        throw normalizeProviderError(err, 'OpenAI');
      }
    },

    async stream({ model, messages, systemInstruction, generationConfig, signal, onDelta }) {
      try {
        const client = getClient();
        const params = buildRequestParams({
          model,
          messages,
          systemInstruction,
          generationConfig,
          stream: true,
        });

        const responseStream = await client.responses.create(params, { signal });
        let fullText = '';
        let usage = null;

        for await (const event of responseStream) {
          if (signal?.aborted) {
            break;
          }
          if (event?.type === 'response.output_text.delta' && typeof event.delta === 'string') {
            fullText += event.delta;
            onDelta(event.delta);
          } else if (event?.type === 'response.completed' && event.response?.usage) {
            const u = event.response.usage;
            usage = {
              inputTokens: u.input_tokens ?? null,
              outputTokens: u.output_tokens ?? null,
              totalTokens: u.total_tokens ?? null,
            };
          }
        }

        return { text: fullText, usage };
      } catch (err) {
        throw normalizeProviderError(err, 'OpenAI');
      }
    },
  };
}
