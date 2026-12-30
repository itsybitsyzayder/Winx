// AI-assisted Story Information Extraction & Candidate Review workflow for Phase 10.
// Uses the existing Phase 3 AI provider architecture, preserves real source references,
// runs duplicate/alias detection, and stages every extracted item strictly as 'pending'
// (never overwriting manually edited character profiles or established story canon).
import { env } from '../../config/env.js';
import { getSupabase } from '../../config/supabase.js';
import { getAvailableModels, getModelById } from '../ai/modelRegistry.js';
import { defaultProviderFactory } from '../ai/providerFactory.js';
import {
  CANDIDATE_ENTITY_TYPES,
  StoryError,
  cleanString,
  findDuplicateCharacter,
  findDuplicateLocation,
  isValidUuid,
} from './storyConstants.js';
import { defaultStoryService } from './storyService.js';

const STORY_EXTRACTION_SYSTEM_INSTRUCTION = `You extract evidence-based structured story entities from a project's writing excerpts.
Return ONLY a valid JSON array (no prose before or after). If nothing concrete is found, return [].

RULES:
1. Extract ONLY facts explicitly supported by the provided text. NEVER invent dates, ages, relationships, or backstories not in the text.
2. Allowed entityType values: "character", "relationship", "event", "location", "fact".
3. Always include a verbatim "sourceExcerpt" (<= 240 chars) from the provided text.
4. Classify "evidenceType" strictly as "source_extracted" (explicitly stated) or "ai_inference" (tentative, confidence <= 0.6).

Each item MUST follow:
{
  "entityType": "character | relationship | event | location | fact",
  "payload": { ...entity-specific fields... },
  "sourceExcerpt": "short verbatim quote",
  "confidence": 0.0 to 1.0,
  "evidenceType": "source_extracted | ai_inference"
}`;

export function parseStoryExtractionJson(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    throw new StoryError('Story analysis returned an empty response.', {
      status: 502,
      code: 'MALFORMED_ANALYSIS_OUTPUT',
    });
  }
  let cleaned = rawText.trim();
  const fence = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) cleaned = fence[1].trim();

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new StoryError('Story analysis returned malformed JSON.', {
      status: 502,
      code: 'MALFORMED_ANALYSIS_OUTPUT',
    });
  }

  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Array.isArray(parsed.candidates)) {
    parsed = parsed.candidates;
  }
  if (!Array.isArray(parsed)) {
    throw new StoryError('Story analysis output must be a JSON array.', {
      status: 502,
      code: 'MALFORMED_ANALYSIS_OUTPUT',
    });
  }
  return parsed;
}

export function createStoryExtractionService({
  getClient = () => getSupabase(),
  storyService = defaultStoryService,
  providerFactory = defaultProviderFactory,
  config = env,
} = {}) {
  const inFlightProjects = new Set();
  const lastRunByProject = new Map();

  function requireClient() {
    try {
      return getClient();
    } catch {
      throw new StoryError('Database service is not configured on the server.', {
        status: 503,
        code: 'DATABASE_NOT_CONFIGURED',
      });
    }
  }

  function resolveModel(modelId = null) {
    if (modelId) {
      const m = getModelById(modelId);
      if (m) return m;
    }
    const available = getAvailableModels(config);
    if (!available.length) {
      throw new StoryError(
        'No AI provider is configured for story analysis. Set GEMINI_API_KEY or OPENAI_API_KEY.',
        { status: 503, code: 'AI_PROVIDER_NOT_CONFIGURED' },
      );
    }
    return available[0];
  }

  async function analyzeProjectSources({ userId, projectId, chapterId = null, documentId = null, modelId = null }) {
    await storyService.verifyProjectOwnership({ userId, projectId });

    if (inFlightProjects.has(projectId)) {
      throw new StoryError('Story analysis is already running for this project.', {
        status: 409,
        code: 'ANALYSIS_IN_PROGRESS',
      });
    }

    inFlightProjects.add(projectId);
    try {
      const supabase = requireClient();
      let sourceType = 'chapter';
      let sourceId = null;
      let sourceTitle = '';
      let sourceText = '';

      if (chapterId && isValidUuid(chapterId)) {
        const { data: ch } = await supabase
          .from('chapters')
          .select('id, title, content')
          .eq('id', chapterId)
          .eq('user_id', userId)
          .eq('project_id', projectId)
          .maybeSingle();
        if (!ch) throw new StoryError('Chapter not found in this project.', { status: 404 });
        sourceType = 'chapter';
        sourceId = ch.id;
        sourceTitle = ch.title;
        sourceText = ch.content || '';
      } else if (documentId && isValidUuid(documentId)) {
        const { data: doc } = await supabase
          .from('documents')
          .select('id, title, extracted_text')
          .eq('id', documentId)
          .eq('user_id', userId)
          .eq('project_id', projectId)
          .maybeSingle();
        if (!doc) throw new StoryError('Document not found in this project.', { status: 404 });
        sourceType = 'document';
        sourceId = doc.id;
        sourceTitle = doc.title;
        sourceText = doc.extracted_text || '';
      } else {
        // Default: analyze the most recently updated non-empty chapter or document in the project
        const { data: chapters } = await supabase
          .from('chapters')
          .select('id, title, content')
          .eq('user_id', userId)
          .eq('project_id', projectId)
          .order('updated_at', { ascending: false })
          .limit(3);

        const usableChapter = (chapters ?? []).find((c) => (c.content || '').trim().length > 0);
        if (usableChapter) {
          sourceType = 'chapter';
          sourceId = usableChapter.id;
          sourceTitle = usableChapter.title;
          sourceText = usableChapter.content;
        } else {
          const { data: docs } = await supabase
            .from('documents')
            .select('id, title, extracted_text')
            .eq('user_id', userId)
            .eq('project_id', projectId)
            .order('updated_at', { ascending: false })
            .limit(3);
          const usableDoc = (docs ?? []).find((d) => (d.extracted_text || '').trim().length > 0);
          if (usableDoc) {
            sourceType = 'document';
            sourceId = usableDoc.id;
            sourceTitle = usableDoc.title;
            sourceText = usableDoc.extracted_text;
          }
        }
      }

      if (!sourceText.trim()) {
        return {
          projectId,
          skipped: true,
          reason: 'No non-empty chapters or documents found in this project to analyze.',
          created: [],
        };
      }

      const [{ characters: existingChars }, { locations: existingLocs }] = await Promise.all([
        storyService.listCharacters({ userId, projectId }),
        storyService.listLocations({ userId, projectId }),
      ]);

      const model = resolveModel(modelId);
      const adapter = providerFactory.getProvider(model.provider);
      const response = await adapter.generate({
        model,
        systemInstruction: STORY_EXTRACTION_SYSTEM_INSTRUCTION,
        messages: [
          {
            role: 'user',
            content: `Source (${sourceType}: ${sourceTitle}):\n\n${sourceText.slice(0, 12000)}`,
          },
        ],
        generationConfig: { temperature: 0.1, maxOutputTokens: 2000 },
      });

      const rawItems = parseStoryExtractionJson(response.text);
      const created = [];

      for (const item of rawItems.slice(0, 25)) {
        if (!item || typeof item !== 'object') continue;
        if (!CANDIDATE_ENTITY_TYPES.includes(item.entityType)) continue;
        if (!item.payload || typeof item.payload !== 'object') continue;

        const evidenceType = item.evidenceType === 'ai_inference' ? 'ai_inference' : 'source_extracted';
        let confidence = Math.max(0, Math.min(1, Number(item.confidence ?? 0.75) || 0.75));
        if (evidenceType === 'ai_inference') confidence = Math.min(confidence, 0.6);

        let duplicateWarning = null;
        if (item.entityType === 'character' && item.payload.name) {
          duplicateWarning = findDuplicateCharacter(
            item.payload.name,
            existingChars,
            item.payload.aliases || [],
          );
        } else if (item.entityType === 'location' && item.payload.name) {
          duplicateWarning = findDuplicateLocation(item.payload.name, existingLocs);
        }

        const { data: saved, error } = await supabase
          .from('story_analysis_candidates')
          .insert({
            user_id: userId,
            project_id: projectId,
            entity_type: item.entityType,
            payload: item.payload,
            duplicate_warning: duplicateWarning,
            source_type: sourceType,
            source_id: sourceId,
            source_title: sourceTitle,
            source_excerpt: cleanString(item.sourceExcerpt, 500),
            confidence: Number(confidence.toFixed(2)),
            evidence_type: evidenceType,
            review_status: 'pending', // NEVER auto-approve into canon
          })
          .select('*')
          .single();

        if (!error && saved) {
          created.push(saved);
        }
      }

      const summary = {
        projectId,
        skipped: false,
        sourceType,
        sourceId,
        sourceTitle,
        createdCount: created.length,
        completedAt: new Date().toISOString(),
      };
      lastRunByProject.set(projectId, summary);

      return { ...summary, created };
    } finally {
      inFlightProjects.delete(projectId);
    }
  }

  async function getAnalysisStatus({ userId, projectId }) {
    await storyService.verifyProjectOwnership({ userId, projectId });
    const { candidates } = await listCandidates({ userId, projectId, reviewStatus: 'pending' });
    return {
      projectId,
      running: inFlightProjects.has(projectId),
      pendingCandidates: candidates.length,
      lastRun: lastRunByProject.get(projectId) ?? null,
    };
  }

  async function listCandidates({ userId, projectId, reviewStatus = null }) {
    await storyService.verifyProjectOwnership({ userId, projectId });
    const supabase = requireClient();
    let query = supabase
      .from('story_analysis_candidates')
      .select('*')
      .eq('user_id', userId)
      .eq('project_id', projectId)
      .order('created_at', { ascending: false });

    if (reviewStatus && ['pending', 'approved', 'rejected'].includes(reviewStatus)) {
      query = query.eq('review_status', reviewStatus);
    }

    const { data, error } = await query;
    if (error) {
      throw new StoryError('Unable to list story analysis candidates.', {
        status: 500,
        code: 'DATABASE_ERROR',
      });
    }
    return { candidates: data ?? [] };
  }

  async function approveCandidate({ userId, candidateId, payloadOverride = null }) {
    if (!isValidUuid(candidateId)) {
      throw new StoryError('Invalid candidate identifier.', { status: 400, code: 'INVALID_ID' });
    }
    const supabase = requireClient();
    const { data: cand, error: loadErr } = await supabase
      .from('story_analysis_candidates')
      .select('*')
      .eq('id', candidateId.trim())
      .eq('user_id', userId)
      .maybeSingle();

    if (loadErr) throw new StoryError('Unable to load candidate.', { status: 500 });
    if (!cand) throw new StoryError('Candidate not found.', { status: 404, code: 'NOT_FOUND' });
    if (cand.review_status === 'approved') {
      return { candidate: cand, createdEntity: null };
    }

    const mergedPayload =
      payloadOverride && typeof payloadOverride === 'object'
        ? { ...(cand.payload || {}), ...payloadOverride }
        : cand.payload || {};

    let createdEntity = null;
    const projectId = cand.project_id;

    if (cand.entity_type === 'character') {
      const res = await storyService.createCharacter({ userId, projectId, payload: mergedPayload });
      createdEntity = res.character;
    } else if (cand.entity_type === 'location') {
      const res = await storyService.createLocation({ userId, projectId, payload: mergedPayload });
      createdEntity = res.location;
    } else if (cand.entity_type === 'event') {
      createdEntity = await storyService.createEvent({
        userId,
        projectId,
        payload: {
          ...mergedPayload,
          chapterId: cand.source_type === 'chapter' ? cand.source_id : mergedPayload.chapterId,
        },
      });
    } else if (cand.entity_type === 'relationship') {
      createdEntity = await storyService.createRelationship({
        userId,
        projectId,
        payload: {
          ...mergedPayload,
          sourceReference: mergedPayload.sourceReference || cand.source_title || '',
        },
      });
    } else if (cand.entity_type === 'fact') {
      createdEntity = await storyService.createFact({
        userId,
        projectId,
        payload: {
          ...mergedPayload,
          status: 'approved',
          evidenceType: cand.evidence_type === 'ai_inference' ? 'user_confirmed' : cand.evidence_type,
          confidence: cand.confidence,
          sourceReference: mergedPayload.sourceReference || cand.source_title || '',
        },
      });
    }

    // Record real source provenance when available
    if (createdEntity?.id) {
      await storyService.addSourceReference({
        userId,
        projectId,
        entityType: cand.entity_type,
        entityId: createdEntity.id,
        chapterId: cand.source_type === 'chapter' ? cand.source_id : null,
        documentId: cand.source_type === 'document' ? cand.source_id : null,
        conversationId: cand.source_type === 'conversation' ? cand.source_id : null,
        sourceExcerpt: cand.source_excerpt || '',
      });
    }

    const { data: updatedCand } = await supabase
      .from('story_analysis_candidates')
      .update({
        review_status: 'approved',
        approved_entity_id: createdEntity?.id ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', cand.id)
      .eq('user_id', userId)
      .select('*')
      .single();

    return { candidate: updatedCand || cand, createdEntity };
  }

  async function rejectCandidate({ userId, candidateId }) {
    if (!isValidUuid(candidateId)) {
      throw new StoryError('Invalid candidate identifier.', { status: 400, code: 'INVALID_ID' });
    }
    const supabase = requireClient();
    const { data, error } = await supabase
      .from('story_analysis_candidates')
      .update({
        review_status: 'rejected',
        updated_at: new Date().toISOString(),
      })
      .eq('id', candidateId.trim())
      .eq('user_id', userId)
      .select('*')
      .maybeSingle();

    if (error) throw new StoryError('Unable to reject candidate.', { status: 500 });
    if (!data) throw new StoryError('Candidate not found.', { status: 404, code: 'NOT_FOUND' });
    return { candidate: data };
  }

  return {
    analyzeProjectSources,
    getAnalysisStatus,
    listCandidates,
    approveCandidate,
    rejectCandidate,
  };
}

export const defaultStoryExtractionService = createStoryExtractionService();
