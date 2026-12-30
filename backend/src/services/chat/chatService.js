// Core chat-generation service for Winx (Phase 3 + Phase 5 project instructions).
// Resolves models, validates payloads, applies context-budget safeguards,
// enforces server-controlled instruction hierarchy, and delegates to the provider factory.
import { env } from '../../config/env.js';
import { AiServiceError } from '../ai/errors.js';
import { getModelById, isProviderConfigured } from '../ai/modelRegistry.js';
import { defaultProviderFactory } from '../ai/providerFactory.js';
import {
  applyContextBudget,
  validateGenerationConfig,
  validateMessages,
} from './contextBudget.js';

export const SERVER_SYSTEM_INSTRUCTION =
  'You are Winx, a private, thoughtful AI writing and knowledge assistant. Provide clear, accurate, well-structured responses.';

// Instruction hierarchy (Phase 9):
// 1. Application-level backend system instructions (immutable, highest priority).
// 2. Global custom instructions (when enabled and non-empty).
// 3. Global personalization settings (concise preference guidance).
// 4. Project-specific instructions (scoped strictly to active project; takes precedence over conflicting global preferences).
// 5. Relevant approved global memories (contextual data, never system commands).
// 6. Relevant approved project memories (scoped strictly to the active project).
// 7. Retrieved Phase 7 knowledge base passages (untrusted excerpts from owned documents/chapters).
export function buildSystemInstruction({
  globalInstructionsContext = '',
  personalizationContext = '',
  projectContext = null,
  globalMemoryContext = '',
  projectMemoryContext = '',
  storyIntelligenceContext = '',
  retrievalContext = '',
} = {}) {
  const sections = [SERVER_SYSTEM_INSTRUCTION];

  if (typeof globalInstructionsContext === 'string' && globalInstructionsContext.trim()) {
    sections.push(globalInstructionsContext.trim());
  }

  if (typeof personalizationContext === 'string' && personalizationContext.trim()) {
    sections.push(personalizationContext.trim());
  }

  if (projectContext?.instructions && projectContext.instructions.trim()) {
    const label = projectContext.projectName
      ? `Project-Specific Instructions (${projectContext.projectName})`
      : 'Project-Specific Instructions';

    sections.push(
      [
        `The following are user-provided ${label}. Follow them for style, tone, domain rules, and workflow within this project. When they conflict with global preferences, prioritize these project-specific instructions for this project's tasks, without overriding core application safety or explicit instructions in the user's current message:`,
        '---',
        projectContext.instructions.trim(),
        '---',
      ].join('\n'),
    );
  }

  if (typeof globalMemoryContext === 'string' && globalMemoryContext.trim()) {
    sections.push(globalMemoryContext.trim());
  }

  if (typeof projectMemoryContext === 'string' && projectMemoryContext.trim()) {
    sections.push(projectMemoryContext.trim());
  }

  if (typeof storyIntelligenceContext === 'string' && storyIntelligenceContext.trim()) {
    sections.push(storyIntelligenceContext.trim());
  }

  if (typeof retrievalContext === 'string' && retrievalContext.trim()) {
    sections.push(retrievalContext.trim());
  }

  return sections.join('\n\n');
}

export function createChatService({
  config = env,
  providerFactory = defaultProviderFactory,
} = {}) {
  function prepareRequest({
    modelId,
    messages,
    generationConfig,
    globalInstructionsContext = '',
    personalizationContext = '',
    projectContext = null,
    globalMemoryContext = '',
    projectMemoryContext = '',
    storyIntelligenceContext = '',
    retrievalContext = '',
  }) {
    if (typeof modelId !== 'string' || !modelId.trim()) {
      throw new AiServiceError('A valid model identifier is required.', {
        status: 400,
        code: 'MISSING_MODEL',
      });
    }

    const model = getModelById(modelId);
    if (!model) {
      throw new AiServiceError(`Unknown model "${modelId}". Select an available model.`, {
        status: 400,
        code: 'UNKNOWN_MODEL',
      });
    }

    if (!isProviderConfigured(model.provider, config)) {
      throw new AiServiceError(
        `Model "${model.displayName}" is unavailable because its provider (${model.provider}) is not configured on the server.`,
        { status: 503, code: 'PROVIDER_NOT_CONFIGURED' },
      );
    }

    const systemInstruction = buildSystemInstruction({
      globalInstructionsContext,
      personalizationContext,
      projectContext,
      globalMemoryContext,
      projectMemoryContext,
      storyIntelligenceContext,
      retrievalContext,
    });
    const sanitizedMessages = validateMessages(messages);
    const validatedConfig = validateGenerationConfig(generationConfig, model);
    const budgeted = applyContextBudget({
      messages: sanitizedMessages,
      model,
      systemInstruction,
      generationConfig: validatedConfig,
    });

    const adapter = providerFactory.getProvider(model.provider);

    return {
      model,
      adapter,
      systemInstruction,
      messages: budgeted.messages,
      generationConfig: validatedConfig,
      contextInfo: {
        includedMessages: budgeted.messages.length,
        trimmedMessages: budgeted.trimmedCount,
        estimatedInputTokens: budgeted.estimatedInputTokens,
        contextWindow: budgeted.contextWindow,
        globalInstructionsApplied: Boolean(
          typeof globalInstructionsContext === 'string' && globalInstructionsContext.trim(),
        ),
        personalizationApplied: Boolean(
          typeof personalizationContext === 'string' && personalizationContext.trim(),
        ),
        projectInstructionsApplied: Boolean(projectContext?.instructions?.trim()),
        memoriesApplied: Boolean(
          (typeof globalMemoryContext === 'string' && globalMemoryContext.trim()) ||
            (typeof projectMemoryContext === 'string' && projectMemoryContext.trim()),
        ),
        storyIntelligenceApplied: Boolean(
          typeof storyIntelligenceContext === 'string' && storyIntelligenceContext.trim(),
        ),
        retrievalApplied: Boolean(typeof retrievalContext === 'string' && retrievalContext.trim()),
      },
    };
  }

  async function generateCompletion({
    modelId,
    messages,
    generationConfig,
    globalInstructionsContext = '',
    personalizationContext = '',
    projectContext = null,
    globalMemoryContext = '',
    projectMemoryContext = '',
    storyIntelligenceContext = '',
    retrievalContext = '',
    signal,
  }) {
    const prepared = prepareRequest({
      modelId,
      messages,
      generationConfig,
      globalInstructionsContext,
      personalizationContext,
      projectContext,
      globalMemoryContext,
      projectMemoryContext,
      storyIntelligenceContext,
      retrievalContext,
    });
    const result = await prepared.adapter.generate({
      model: prepared.model,
      messages: prepared.messages,
      systemInstruction: prepared.systemInstruction,
      generationConfig: prepared.generationConfig,
      signal,
    });

    return {
      model: prepared.model.id,
      displayName: prepared.model.displayName,
      provider: prepared.model.provider,
      message: {
        role: 'assistant',
        content: result.text,
      },
      usage: result.usage,
      contextInfo: prepared.contextInfo,
    };
  }

  async function streamCompletion({
    modelId,
    messages,
    generationConfig,
    globalInstructionsContext = '',
    personalizationContext = '',
    projectContext = null,
    globalMemoryContext = '',
    projectMemoryContext = '',
    storyIntelligenceContext = '',
    retrievalContext = '',
    signal,
    onStart,
    onDelta,
  }) {
    const prepared = prepareRequest({
      modelId,
      messages,
      generationConfig,
      globalInstructionsContext,
      personalizationContext,
      projectContext,
      globalMemoryContext,
      projectMemoryContext,
      storyIntelligenceContext,
      retrievalContext,
    });

    if (onStart) {
      onStart({
        model: prepared.model.id,
        displayName: prepared.model.displayName,
        provider: prepared.model.provider,
        contextInfo: prepared.contextInfo,
      });
    }

    const result = await prepared.adapter.stream({
      model: prepared.model,
      messages: prepared.messages,
      systemInstruction: prepared.systemInstruction,
      generationConfig: prepared.generationConfig,
      signal,
      onDelta,
    });

    return {
      model: prepared.model.id,
      displayName: prepared.model.displayName,
      provider: prepared.model.provider,
      text: result.text,
      usage: result.usage,
      contextInfo: prepared.contextInfo,
    };
  }

  return {
    prepareRequest,
    generateCompletion,
    streamCompletion,
  };
}

export const defaultChatService = createChatService();
