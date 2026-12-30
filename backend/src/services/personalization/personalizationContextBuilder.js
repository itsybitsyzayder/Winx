// Concise, bounded prompt context builder for Phase 9 Global Personalization Settings
// and Global Custom Instructions.
// - Never injects disabled global instructions.
// - Never dumps raw database fields or unset defaults.
// - Respects a conservative token budget and explicit precedence rules.

const LENGTH_GUIDANCE = {
  concise: 'Keep responses concise and focused without unnecessary padding.',
  balanced: 'Provide balanced responses with clear detail and reasonable brevity.',
  detailed: 'Provide thorough, detailed responses covering relevant nuances.',
};

const STYLE_GUIDANCE = {
  casual: 'Use a relaxed, approachable communication style.',
  professional: 'Use a clear, professional communication style.',
  conversational: 'Use a natural, conversational style.',
  academic: 'Use a clear, well-reasoned academic style.',
  friendly: 'Use a warm, friendly communication style.',
};

const TONE_GUIDANCE = {
  neutral: 'Maintain a calm, neutral tone.',
  friendly: 'Maintain a warm, friendly tone.',
  formal: 'Maintain a formal, measured tone.',
  encouraging: 'Maintain a supportive, encouraging tone.',
  direct: 'Maintain a direct, straightforward tone.',
};

const FORMATTING_GUIDANCE = {
  paragraphs: 'Prefer flowing paragraph-based prose over bullet lists unless a list is clearly needed.',
  structured: 'Use clean headings and bullet lists where they improve readability.',
  minimal: 'Keep formatting minimal and understated without excessive headings or markup.',
  detailed_structured: 'Organize complex answers with structured sections, headings, and lists.',
};

const EXPLANATION_GUIDANCE = {
  simple: 'Explain concepts simply in clear, accessible steps.',
  moderate: 'Provide moderate explanation depth suitable for an informed reader.',
  advanced: 'Provide advanced, in-depth explanations without oversimplifying.',
};

const TECHNICAL_LANGUAGE_GUIDANCE = {
  avoid: 'Avoid unnecessary technical jargon; explain terms plainly when they must be used.',
  appropriate: 'Use technical terminology when appropriate to the topic.',
  prefer_technical: 'Use precise technical terminology and explanations where relevant.',
};

export function buildPersonalizationContext({
  settings = null,
  globalInstructions = null,
} = {}) {
  // 1. Global Custom Instructions (ONLY when enabled AND non-empty)
  let globalInstructionsContext = '';
  const instructionsEnabled = globalInstructions?.is_enabled === true;
  const rawInstructions =
    typeof globalInstructions?.instructions === 'string'
      ? globalInstructions.instructions.trim()
      : '';

  if (instructionsEnabled && rawInstructions.length > 0) {
    globalInstructionsContext = [
      'The following are user-provided Global Custom Instructions. Apply them across conversations unless overridden by more specific active project instructions, explicit instructions in the current user message, or core application safety rules:',
      '---',
      rawInstructions,
      '---',
    ].join('\n');
  }

  // 2. Concise Personalization Settings (ONLY for explicitly configured preferences)
  const lines = [];
  if (settings && typeof settings === 'object') {
    if (typeof settings.preferred_language === 'string' && settings.preferred_language.trim()) {
      lines.push(
        `- Preferred language: Respond in ${settings.preferred_language.trim()} by default unless the user writes or explicitly requests another language.`,
      );
    }
    if (settings.response_length && LENGTH_GUIDANCE[settings.response_length]) {
      lines.push(`- Response length: ${LENGTH_GUIDANCE[settings.response_length]}`);
    }
    if (settings.communication_style && STYLE_GUIDANCE[settings.communication_style]) {
      lines.push(`- Communication style: ${STYLE_GUIDANCE[settings.communication_style]}`);
    }
    if (settings.response_tone && TONE_GUIDANCE[settings.response_tone]) {
      lines.push(`- Tone: ${TONE_GUIDANCE[settings.response_tone]}`);
    }
    if (settings.formatting_preference && FORMATTING_GUIDANCE[settings.formatting_preference]) {
      lines.push(`- Formatting: ${FORMATTING_GUIDANCE[settings.formatting_preference]}`);
    }
    if (settings.explanation_detail && EXPLANATION_GUIDANCE[settings.explanation_detail]) {
      lines.push(`- Explanation depth: ${EXPLANATION_GUIDANCE[settings.explanation_detail]}`);
    }
    if (
      settings.technical_language_preference &&
      TECHNICAL_LANGUAGE_GUIDANCE[settings.technical_language_preference]
    ) {
      lines.push(
        `- Technical language: ${TECHNICAL_LANGUAGE_GUIDANCE[settings.technical_language_preference]}`,
      );
    }
  }

  const personalizationContext =
    lines.length > 0
      ? [
          'Global Personalization Preferences (guide presentation without compromising factual accuracy, active project instructions, or explicit instructions in the current user message):',
          ...lines,
        ].join('\n')
      : '';

  return {
    globalInstructionsContext,
    personalizationContext,
    globalInstructionsApplied: Boolean(globalInstructionsContext),
    personalizationApplied: Boolean(personalizationContext),
  };
}
