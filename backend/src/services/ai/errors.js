// Normalized AI error class and provider error mapper.
// Never includes raw API keys, provider stack traces, or private user messages.

export class AiServiceError extends Error {
  constructor(message, { status = 500, code = 'AI_ERROR', retryable = false } = {}) {
    super(message);
    this.name = 'AiServiceError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}

export function isAbortError(err) {
  if (!err) return false;
  if (err.name === 'AbortError' || err.name === 'APIUserAbortError') return true;
  const msg = String(err.message ?? '').toLowerCase();
  return msg.includes('aborted') || msg.includes('abort');
}

export function normalizeProviderError(err, providerLabel = 'AI provider') {
  if (err instanceof AiServiceError) {
    return err;
  }

  if (isAbortError(err)) {
    return new AiServiceError('Generation was stopped.', {
      status: 499,
      code: 'GENERATION_ABORTED',
      retryable: false,
    });
  }

  const rawStatus = Number(err?.status ?? err?.statusCode ?? err?.code ?? 0);
  const msg = String(err?.message ?? '').toLowerCase();

  if (
    rawStatus === 401 ||
    msg.includes('api key not valid') ||
    msg.includes('incorrect api key') ||
    msg.includes('invalid api key') ||
    msg.includes('unauthorized')
  ) {
    return new AiServiceError(
      `${providerLabel} rejected the configured API key. Verify backend environment credentials.`,
      { status: 502, code: 'PROVIDER_AUTH_ERROR', retryable: false },
    );
  }

  if (
    rawStatus === 429 ||
    msg.includes('rate limit') ||
    msg.includes('quota') ||
    msg.includes('resource_exhausted') ||
    msg.includes('too many requests')
  ) {
    return new AiServiceError(
      `${providerLabel} rate limit or quota reached. Please wait a moment and try again.`,
      { status: 429, code: 'PROVIDER_RATE_LIMITED', retryable: true },
    );
  }

  if (
    rawStatus === 408 ||
    rawStatus === 504 ||
    err?.name === 'APIConnectionTimeoutError' ||
    msg.includes('timed out') ||
    msg.includes('timeout')
  ) {
    return new AiServiceError(`${providerLabel} took too long to respond. Please try again.`, {
      status: 504,
      code: 'PROVIDER_TIMEOUT',
      retryable: true,
    });
  }

  if (rawStatus === 404 || msg.includes('model not found') || msg.includes('not found for api')) {
    return new AiServiceError(
      `The selected model is currently unavailable from ${providerLabel}.`,
      { status: 502, code: 'MODEL_UNAVAILABLE', retryable: false },
    );
  }

  if (rawStatus === 400 || msg.includes('invalid argument') || msg.includes('context length')) {
    return new AiServiceError(
      `${providerLabel} could not process this request. Try shortening the message or starting a new chat.`,
      { status: 400, code: 'INVALID_PROVIDER_REQUEST', retryable: false },
    );
  }

  if (
    err?.name === 'APIConnectionError' ||
    msg.includes('enotfound') ||
    msg.includes('econnrefused') ||
    msg.includes('fetch failed') ||
    msg.includes('network')
  ) {
    return new AiServiceError(
      `Could not reach ${providerLabel}. Check server network connectivity and try again.`,
      { status: 502, code: 'PROVIDER_NETWORK_ERROR', retryable: true },
    );
  }

  return new AiServiceError(
    `${providerLabel} returned an unexpected error. Please try again later.`,
    { status: 502, code: 'PROVIDER_ERROR', retryable: true },
  );
}
