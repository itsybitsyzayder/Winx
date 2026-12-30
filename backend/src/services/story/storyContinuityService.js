// Evidence-based Continuity Tracking service for Phase 10.
// Surfaces reviewable observations (never rewrites chapters or assumes every
// difference is an error — flashbacks, retcons, and unreliable narrators may be intentional).
import { getSupabase } from '../../config/supabase.js';
import {
  CONTINUITY_REVIEW_STATUSES,
  StoryError,
  cleanString,
  isValidUuid,
} from './storyConstants.js';
import { defaultStoryService } from './storyService.js';
import { extractNumbers, tokenizeForComparison } from '../memory/dedupAndConflictService.js';

export function detectContinuityObservations({
  characters = [],
  events = [],
  locations = [],
  facts = [],
}) {
  const observations = [];
  const charById = new Map(characters.map((c) => [c.id, c]));
  const locById = new Map(locations.map((l) => [l.id, l]));

  const sortedEvents = [...events].sort(
    (a, b) => (a.chronological_order ?? 0) - (b.chronological_order ?? 0),
  );

  // 1. Deceased character appearing in a later non-flashback chronological event
  const deathOrderByChar = new Map();
  for (const ev of sortedEvents) {
    if (ev.event_type === 'death' && ev.status !== 'alternate') {
      for (const cid of ev.participant_character_ids || []) {
        if (!deathOrderByChar.has(cid)) {
          deathOrderByChar.set(cid, { order: ev.chronological_order ?? 0, event: ev });
        }
      }
    }
  }

  for (const ev of sortedEvents) {
    if (ev.status === 'flashback' || ev.status === 'alternate') continue;
    for (const cid of ev.participant_character_ids || []) {
      const deathRec = deathOrderByChar.get(cid);
      if (deathRec && (ev.chronological_order ?? 0) > deathRec.order) {
        const ch = charById.get(cid);
        observations.push({
          key: `deceased:${cid}:${ev.id}`,
          title: `Possible post-death appearance: ${ch?.name || 'Character'}`,
          description: `${ch?.name || 'This character'} participates in "${ev.title}" (order ${ev.chronological_order}) after their death event "${deathRec.event.title}" (order ${deathRec.order}). Check if this scene is a flashback, vision, or continuity slip.`,
          issueType: 'deceased_appearance',
          entityType: 'character',
          entityId: cid,
          conflictingInfo: `Death event: "${deathRec.event.title}" vs. later event: "${ev.title}"`,
          sourceReference: `Timeline events: ${deathRec.event.title} / ${ev.title}`,
          confidence: 0.85,
        });
      }
    }
  }

  // 2. Character appearing in two distinct locations on the same confirmed story_date
  const seenCharDate = new Map();
  for (const ev of sortedEvents) {
    if (ev.date_precision !== 'confirmed' || !ev.story_date || !ev.location_id) continue;
    const dateKey = ev.story_date.trim().toLowerCase();
    for (const cid of ev.participant_character_ids || []) {
      const key = `${cid}::${dateKey}`;
      const prev = seenCharDate.get(key);
      if (prev && prev.location_id !== ev.location_id) {
        const ch = charById.get(cid);
        const locA = locById.get(prev.location_id)?.name || 'Location A';
        const locB = locById.get(ev.location_id)?.name || 'Location B';
        observations.push({
          key: `loc:${cid}:${dateKey}`,
          title: `Location overlap on ${ev.story_date}: ${ch?.name || 'Character'}`,
          description: `${ch?.name || 'This character'} is listed at "${locA}" ("${prev.title}") and "${locB}" ("${ev.title}") on the same confirmed date (${ev.story_date}). Verify travel timing or date precision.`,
          issueType: 'location_conflict',
          entityType: 'character',
          entityId: cid,
          conflictingInfo: `${locA} (${prev.title}) vs. ${locB} (${ev.title})`,
          sourceReference: `Confirmed date: ${ev.story_date}`,
          confidence: 0.75,
        });
      } else if (!prev) {
        seenCharDate.set(key, ev);
      }
    }
  }

  // 3. Numeric contradiction between two approved story facts on the same subject/topic
  const approvedFacts = facts.filter((f) => f.status === 'approved');
  for (let i = 0; i < approvedFacts.length; i += 1) {
    const fA = approvedFacts[i];
    const numsA = extractNumbers(fA.fact);
    if (numsA.length === 0) continue;
    const tokensA = new Set(tokenizeForComparison(fA.fact).filter((t) => !/^\d+$/.test(t)));

    for (let j = i + 1; j < approvedFacts.length; j += 1) {
      const fB = approvedFacts[j];
      if (fA.subject_id && fB.subject_id && fA.subject_id !== fB.subject_id) continue;
      const numsB = extractNumbers(fB.fact);
      if (numsB.length === 0 || numsA.join(',') === numsB.join(',')) continue;

      const tokensB = new Set(tokenizeForComparison(fB.fact).filter((t) => !/^\d+$/.test(t)));
      let overlap = 0;
      for (const t of tokensA) {
        if (tokensB.has(t)) overlap += 1;
      }
      const ratio =
        Math.min(tokensA.size, tokensB.size) > 0
          ? overlap / Math.min(tokensA.size, tokensB.size)
          : 0;

      if (ratio >= 0.5) {
        observations.push({
          key: `fact:${fA.id}:${fB.id}`,
          title: 'Possible numeric inconsistency between story facts',
          description: `Two approved facts share the same subject/topic but contain different numbers (${numsA.join(', ')} vs ${numsB.join(', ')}). Confirm whether this reflects a time jump or a continuity mismatch.`,
          issueType: 'age_mismatch',
          entityType: fA.subject_type || 'project',
          entityId: fA.subject_id || null,
          conflictingInfo: `"${fA.fact}" vs. "${fB.fact}"`,
          sourceReference: [fA.source_reference, fB.source_reference].filter(Boolean).join(' | '),
          confidence: 0.72,
        });
      }
    }
  }

  return observations;
}

export function createStoryContinuityService({
  getClient = () => getSupabase(),
  storyService = defaultStoryService,
} = {}) {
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

  async function listContinuityIssues({ userId, projectId, reviewStatus = null }) {
    await storyService.verifyProjectOwnership({ userId, projectId });
    const supabase = requireClient();
    let query = supabase
      .from('story_continuity_issues')
      .select('*')
      .eq('user_id', userId)
      .eq('project_id', projectId)
      .order('updated_at', { ascending: false });

    if (reviewStatus && CONTINUITY_REVIEW_STATUSES.includes(reviewStatus)) {
      query = query.eq('review_status', reviewStatus);
    }

    const { data, error } = await query;
    if (error) {
      throw new StoryError('Unable to load continuity issues.', {
        status: 500,
        code: 'DATABASE_ERROR',
      });
    }
    return { issues: data ?? [] };
  }

  async function runContinuityCheck({ userId, projectId }) {
    await storyService.verifyProjectOwnership({ userId, projectId });
    const [{ characters }, { events }, { locations }, { facts }, { issues: existingIssues }] =
      await Promise.all([
        storyService.listCharacters({ userId, projectId }),
        storyService.listEvents({ userId, projectId }),
        storyService.listLocations({ userId, projectId }),
        storyService.listFacts({ userId, projectId, status: 'approved' }),
        listContinuityIssues({ userId, projectId }),
      ]);

    const detected = detectContinuityObservations({ characters, events, locations, facts });
    const existingKeys = new Set(
      existingIssues.map((iss) => iss.metadata?.observationKey).filter(Boolean),
    );

    const supabase = requireClient();
    const created = [];
    for (const obs of detected) {
      if (existingKeys.has(obs.key)) continue;
      const { data, error } = await supabase
        .from('story_continuity_issues')
        .insert({
          user_id: userId,
          project_id: projectId,
          title: obs.title,
          description: obs.description,
          issue_type: obs.issueType,
          entity_type: obs.entityType,
          entity_id: obs.entityId,
          conflicting_info: obs.conflictingInfo,
          source_reference: obs.sourceReference,
          confidence: obs.confidence,
          review_status: 'open',
          metadata: { observationKey: obs.key },
        })
        .select('*')
        .single();
      if (!error && data) {
        created.push(data);
      }
    }

    return {
      checkedEntities: {
        characters: characters.length,
        events: events.length,
        locations: locations.length,
        facts: facts.length,
      },
      newIssues: created,
      totalOpen: existingIssues.filter((i) => i.review_status === 'open').length + created.length,
    };
  }

  async function updateContinuityIssue({ userId, issueId, reviewStatus, resolutionNote }) {
    if (!isValidUuid(issueId)) {
      throw new StoryError('Invalid continuity issue identifier.', {
        status: 400,
        code: 'INVALID_ID',
      });
    }
    if (reviewStatus !== undefined && !CONTINUITY_REVIEW_STATUSES.includes(reviewStatus)) {
      throw new StoryError(
        `Invalid reviewStatus. Allowed: ${CONTINUITY_REVIEW_STATUSES.join(', ')}.`,
        { status: 400, code: 'INVALID_STATUS' },
      );
    }

    const patch = { updated_at: new Date().toISOString() };
    if (reviewStatus !== undefined) patch.review_status = reviewStatus;
    if (resolutionNote !== undefined) patch.resolution_note = cleanString(resolutionNote, 1000);

    const supabase = requireClient();
    const { data, error } = await supabase
      .from('story_continuity_issues')
      .update(patch)
      .eq('id', issueId.trim())
      .eq('user_id', userId)
      .select('*')
      .maybeSingle();

    if (error) {
      throw new StoryError('Unable to update continuity issue.', {
        status: 500,
        code: 'DATABASE_ERROR',
      });
    }
    if (!data) {
      throw new StoryError('Continuity issue not found.', { status: 404, code: 'NOT_FOUND' });
    }
    return data;
  }

  return {
    listContinuityIssues,
    runContinuityCheck,
    updateContinuityIssue,
  };
}

export const defaultStoryContinuityService = createStoryContinuityService();
