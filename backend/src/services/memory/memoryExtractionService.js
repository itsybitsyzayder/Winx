// AI-powered memory extraction service for Phase 8.
// Processes completed conversations in batches, validates structured JSON output,
// distinguishes user-stated facts from AI inferences, runs dedup & conflict detection,
// and saves new entries strictly as 'candidate' for owner review.
import { env } from '../../config/env.js';
import { getSupabase } from '../../config/supabase.js';
import { getAvailableModels, getModelById } from '../ai/modelRegistry.js';
import { defaultProviderFactory } from '../ai/providerFactory.js';
import {
  EVIDENCE_TYPES,
  MAX_MEMORY_CONTENT_LENGTH,
  MEMORY_CATEGORIES,
  MEMORY_TYPES,
  MemoryError,
  clampConfidence,
  clampImportance,
  containsSensitiveSecret,
  isValidUuid,
  normalizeMemoryCategory,
} from './memoryConstants.js';
import { analyzeCandidateAgainstExisting } from './dedupAndConflictService.js';
import { defaultMemoryService } from './memoryService.js';

const EXTRACTION_SYSTEM_INSTRUCTION = `You extract concise, durable memory candidates from a private conversation transcript for Winx.
Return ONLY a valid JSON array (no prose before or after). If nothing durable should be remembered, return [].

RULES:
1. Extract ONLY meaningful, reusable information:
   - Recurring user preferences or writing preferences
   - Explicit character facts, story continuity, world rules, or project decisions
   - Recurring instructions or explicit corrections stated by the user
2. NEVER extract:
   - Temporary questions, casual remarks, greetings, or one-off requests
   - Unsupported assumptions or leaps of logic (e.g., if user says "my character has two older brothers", do NOT infer "the character is the youngest of five")
   - Pure AI speculation not confirmed by the user
   - Passwords, API keys, tokens, or sensitive credentials
3. Classify evidenceType strictly:
   - "user_stated": explicitly stated by the user
   - "user_confirmed": explicitly confirmed by the user after discussion
   - "ai_inference": tentative inference (keep confidence <= 0.6)
4. Reference ONLY an exact messageId present in the transcript. Never invent message IDs.

Each array item MUST follow this exact JSON schema:
{
  "content": "Concise single-sentence fact or preference",
  "category": "${MEMORY_CATEGORIES.join(' | ')}",
  "memoryType": "${MEMORY_TYPES.join(' | ')}",
  "scopeType": "global | project",
  "evidenceType": "${EVIDENCE_TYPES.join(' | ')}",
  "confidence": 0.0 to 1.0,
  "importance": 1 to 5,
  "sourceMessageId": "exact message id from transcript",
  "sourceExcerpt": "short verbatim quote from that message (<= 240 chars)"
}`;

export function parseExtractionJson(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    throw new MemoryError('AI extraction returned an empty response.', {
      status: 502,
      code: 'MALFORMED_EXTRACTION_OUTPUT',
    });
  }

  let cleaned = rawText.trim();
  // Strip optional markdown code fences
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new MemoryError('AI extraction returned malformed JSON.', {
      status: 502,
      code: 'MALFORMED_EXTRACTION_OUTPUT',
    });
  }

  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Array.isArray(parsed.candidates)) {
    parsed = parsed.candidates;
  }

  if (!Array.isArray(parsed)) {
    throw new MemoryError('AI extraction output must be a JSON array.', {
      status: 502,
      code: 'MALFORMED_EXTRACTION_OUTPUT',
    });
  }

  return parsed;
}

export function validateExtractedCandidates(rawItems, { validMessagesById, conversationProjectId }) {
  const valid = [];
  const rejectedReasons = [];

  for (const item of rawItems.slice(0, 20)) {
    if (!item || typeof item !== 'object') {
      rejectedReasons.push('Non-object candidate skipped');
      continue;
    }

    const content = typeof item.content === 'string' ? item.content.trim() : '';
    if (!content || content.length > MAX_MEMORY_CONTENT_LENGTH) {
      rejectedReasons.push('Empty or oversized candidate skipped');
      continue;
    }

    if (containsSensitiveSecret(content)) {
      rejectedReasons.push('Candidate containing sensitive credential skipped');
      continue;
    }

    const evidenceType = EVIDENCE_TYPES.includes(item.evidenceType)
      ? item.evidenceType
      : 'ai_inference';

    // Reject low-confidence pure AI speculation automatically
    let confidence = clampConfidence(item.confidence, evidenceType === 'ai_inference' ? 0.5 : 0.85);
    if (evidenceType === 'ai_inference') {
      confidence = Math.min(confidence, 0.65);
      if (confidence < 0.45) {
        rejectedReasons.push('Low-confidence AI speculation skipped');
        continue;
      }
    }

    // Never fabricate message IDs: verify sourceMessageId actually exists in the conversation
    const sourceMsg =
      typeof item.sourceMessageId === 'string' && validMessagesById.has(item.sourceMessageId)
        ? validMessagesById.get(item.sourceMessageId)
        : null;

    // Never allow a candidate from an unattached general conversation to claim project scope
    const requestedScope = item.scopeType === 'project' ? 'project' : 'global';
    const scopeType = conversationProjectId && requestedScope === 'project' ? 'project' : 'global';
    const projectId = scopeType === 'project' ? conversationProjectId : null;

    valid.push({
      content,
      category: normalizeMemoryCategory(item.category, 'general_facts'),
      memoryType: MEMORY_TYPES.includes(item.memoryType) ? item.memoryType : 'fact',
      scopeType,
      projectId,
      evidenceType,
      confidence,
      importance: clampImportance(item.importance, 3),
      sourceMessageId: sourceMsg ? sourceMsg.id : null,
      sourceExcerpt:
        typeof item.sourceExcerpt === 'string' && item.sourceExcerpt.trim()
          ? item.sourceExcerpt.trim().slice(0, 240)
          : sourceMsg
            ? String(sourceMsg.content || '').slice(0, 240)
            : '',
      sourceTimestamp: sourceMsg?.created_at ?? new Date().toISOString(),
    });
  }

  return { valid, rejectedReasons };
}

export function createMemoryExtractionService({
  supabaseClient = null,
  memoryService = defaultMemoryService,
  providerFactory = defaultProviderFactory,
  config = env,
} = {}) {
  const inFlightConversations = new Set();

  function db() {
    return supabaseClient ?? getSupabase();
  }

  function resolveExtractionModel(requestedModelId = null) {
    if (requestedModelId) {
      const m = getModelById(requestedModelId);
      if (m) return m;
    }
    const available = getAvailableModels(config);
    if (!available.length) {
      throw new MemoryError(
        'No AI provider is configured for memory extraction. Configure GEMINI_API_KEY or OPENAI_API_KEY.',
        { status: 503, code: 'AI_PROVIDER_NOT_CONFIGURED' },
      );
    }
    return available[0];
  }

  async function extractFromConversation({
    userId,
    conversationId,
    modelId = null,
    force = false,
  }) {
    if (!isValidUuid(conversationId)) {
      throw new MemoryError('A valid conversationId is required.', {
        status: 400,
        code: 'INVALID_CONVERSATION_ID',
      });
    }

    if (inFlightConversations.has(conversationId)) {
      throw new MemoryError('Memory extraction is already running for this conversation.', {
        status: 409,
        code: 'EXTRACTION_IN_PROGRESS',
      });
    }

    inFlightConversations.add(conversationId);
    try {
      // 1. Verify conversation ownership
      const { data: conversation, error: convError } = await db()
        .from('conversations')
        .select('id, user_id, title, project_id, last_memory_extracted_message_id')
        .eq('id', conversationId)
        .eq('user_id', userId)
        .maybeSingle();

      if (convError) {
        throw new MemoryError('Unable to load conversation for extraction.', {
          status: 500,
          code: 'DB_ERROR',
        });
      }
      if (!conversation) {
        throw new MemoryError('Conversation not found.', {
          status: 404,
          code: 'CONVERSATION_NOT_FOUND',
        });
      }

      // 2. Load completed messages in chronological order
      const { data: allMessages, error: msgError } = await db()
        .from('messages')
        .select('id, role, content, status, created_at')
        .eq('conversation_id', conversationId)
        .eq('user_id', userId)
        .eq('status', 'completed')
        .order('created_at', { ascending: true });

      if (msgError) {
        throw new MemoryError('Unable to load conversation messages.', {
          status: 500,
          code: 'DB_ERROR',
        });
      }

      const completedMessages = allMessages ?? [];
      if (completedMessages.length === 0) {
        return {
          conversationId,
          skipped: true,
          reason: 'No completed messages to extract.',
          created: [],
          skippedDuplicates: [],
          conflicts: [],
        };
      }

      // 3. Batch watermark check to avoid duplicate extraction of already-processed turns
      let messagesToProcess = completedMessages;
      if (!force && conversation.last_memory_extracted_message_id) {
        const lastIdx = completedMessages.findIndex(
          (m) => m.id === conversation.last_memory_extracted_message_id,
        );
        if (lastIdx >= 0) {
          messagesToProcess = completedMessages.slice(lastIdx + 1);
        }
      }

      if (messagesToProcess.length === 0) {
        return {
          conversationId,
          skipped: true,
          reason: 'Conversation has no new messages since last memory extraction.',
          created: [],
          skippedDuplicates: [],
          conflicts: [],
        };
      }

      // Bound transcript size per batch
      const batch = messagesToProcess.slice(-30);
      const validMessagesById = new Map(batch.map((m) => [m.id, m]));

      const transcript = batch
        .map((m) => `[${m.id}] ${m.role.toUpperCase()}: ${String(m.content || '').slice(0, 1500)}`)
        .join('\n\n');

      const scopeHint = conversation.project_id
        ? `This conversation belongs to a project (projectId: ${conversation.project_id}). Use "project" scope for story/character/project details and "global" scope for general user/writing preferences.`
        : 'This is a general conversation outside any project. Use "global" scope for all candidates.';

      // 4. Call existing Phase 3 AI provider architecture
      const model = resolveExtractionModel(modelId);
      const adapter = providerFactory.getProvider(model.provider);
      const response = await adapter.generate({
        model,
        systemInstruction: EXTRACTION_SYSTEM_INSTRUCTION,
        messages: [
          {
            role: 'user',
            content: `${scopeHint}\n\nConversation Title: ${conversation.title || 'Untitled'}\n\nTranscript:\n${transcript}`,
          },
        ],
        generationConfig: { temperature: 0.1, maxOutputTokens: 1500 },
      });

      const rawItems = parseExtractionJson(response.text);
      const { valid } = validateExtractedCandidates(rawItems, {
        validMessagesById,
        conversationProjectId: conversation.project_id ?? null,
      });

      // 5. Deduplicate, detect conflicts, and persist valid entries strictly as 'candidate'
      const created = [];
      const skippedDuplicates = [];
      const conflicts = [];

      for (const candidate of valid) {
        const existingInScope = await memoryService.listExistingScopeMemories({
          userId,
          scopeType: candidate.scopeType,
          projectId: candidate.projectId,
        });

        const analysis = analyzeCandidateAgainstExisting(candidate, existingInScope);

        // Skip near-identical duplicates instead of creating clutter
        if (analysis.isDuplicate && !analysis.hasConflict) {
          skippedDuplicates.push({
            content: candidate.content,
            matchedMemoryId: analysis.duplicateMatch.matchedMemoryId,
            similarity: analysis.duplicateMatch.similarity,
          });
          continue;
        }

        const { memory } = await memoryService.createMemory({
          userId,
          content: candidate.content,
          scopeType: candidate.scopeType,
          projectId: candidate.projectId,
          category: candidate.category,
          memoryType: candidate.memoryType,
          confidence: candidate.confidence,
          evidenceType: candidate.evidenceType,
          status: 'candidate', // NEVER auto-approve extracted candidates
          importance: candidate.importance,
          sourceSummary: `Extracted from "${conversation.title || 'Conversation'}"`,
          source: {
            conversationId: conversation.id,
            messageId: candidate.sourceMessageId,
            sourceType: 'conversation',
            sourceExcerpt: candidate.sourceExcerpt,
            sourceTimestamp: candidate.sourceTimestamp,
          },
          metadata: {
            extractedFromConversationId: conversation.id,
            extractionModel: model.id,
            ...(analysis.hasConflict ? { conflictWarning: analysis.conflictMatch } : {}),
          },
          checkConflicts: false,
        });

        created.push(memory);
        if (analysis.hasConflict) {
          conflicts.push({
            candidateId: memory.id,
            ...analysis.conflictMatch,
          });
        }
      }

      // 6. Advance conversation extraction watermark
      const lastProcessed = batch[batch.length - 1];
      await db()
        .from('conversations')
        .update({
          last_memory_extracted_at: new Date().toISOString(),
          last_memory_extracted_message_id: lastProcessed.id,
        })
        .eq('id', conversationId)
        .eq('user_id', userId);

      return {
        conversationId,
        skipped: false,
        processedMessages: batch.length,
        created,
        skippedDuplicates,
        conflicts,
      };
    } finally {
      inFlightConversations.delete(conversationId);
    }
  }

  return {
    extractFromConversation,
  };
}

export const defaultMemoryExtractionService = createMemoryExtractionService();
