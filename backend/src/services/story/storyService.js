// Core Phase 10 CRUD service for Characters, Relationships, Timeline Events,
// Locations, Story Facts, and Source References.
// Every operation verifies `userId` and `projectId` ownership on the backend.
import { getSupabase } from '../../config/supabase.js';
import {
  DATE_PRECISIONS,
  EVENT_STATUSES,
  EVENT_TYPES,
  FACT_CATEGORIES,
  FACT_EVIDENCE_TYPES,
  FACT_STATUSES,
  FACT_SUBJECT_TYPES,
  RELATIONSHIP_STATUSES,
  StoryError,
  cleanAliases,
  cleanString,
  findDuplicateCharacter,
  findDuplicateLocation,
  isValidUuid,
} from './storyConstants.js';

function handleDbError(error, fallbackMessage) {
  if (!error) return;
  if (error.code === '42P01' || error.code === '42703') {
    throw new StoryError(
      'Story intelligence tables are not initialized yet. Apply supabase/migrations/0009_story_intelligence.sql.',
      { status: 503, code: 'SCHEMA_NOT_READY' },
    );
  }
  throw new StoryError(fallbackMessage, { status: 500, code: 'DATABASE_ERROR' });
}

export function createStoryService({ getClient = () => getSupabase() } = {}) {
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

  async function verifyProjectOwnership({ userId, projectId }) {
    if (!isValidUuid(projectId)) {
      throw new StoryError('Invalid project identifier.', {
        status: 400,
        code: 'INVALID_PROJECT_ID',
      });
    }
    const supabase = requireClient();
    const { data, error } = await supabase
      .from('projects')
      .select('id, user_id, name')
      .eq('id', projectId.trim())
      .eq('user_id', userId)
      .maybeSingle();

    handleDbError(error, 'Unable to verify project ownership.');
    if (!data) {
      throw new StoryError('Project not found.', { status: 404, code: 'PROJECT_NOT_FOUND' });
    }
    return data;
  }

  async function verifyEntityInProject({ table, id, userId, projectId, label }) {
    if (!id) return null;
    if (!isValidUuid(id)) {
      throw new StoryError(`Invalid ${label} identifier.`, { status: 400, code: 'INVALID_ID' });
    }
    const supabase = requireClient();
    const { data, error } = await supabase
      .from(table)
      .select('id, user_id, project_id')
      .eq('id', id.trim())
      .eq('user_id', userId)
      .eq('project_id', projectId)
      .maybeSingle();

    handleDbError(error, `Unable to verify ${label}.`);
    if (!data) {
      throw new StoryError(`${label} not found in this project.`, {
        status: 404,
        code: 'ENTITY_NOT_FOUND',
      });
    }
    return data;
  }

  // ==========================================================================
  // SOURCE REFERENCES
  // ==========================================================================
  async function addSourceReference({
    userId,
    projectId,
    entityType,
    entityId,
    documentId = null,
    chapterId = null,
    conversationId = null,
    messageId = null,
    sourceExcerpt = '',
    metadata = {},
  }) {
    const supabase = requireClient();
    const { data, error } = await supabase
      .from('story_source_references')
      .insert({
        user_id: userId,
        project_id: projectId,
        entity_type: entityType,
        entity_id: entityId,
        document_id: isValidUuid(documentId) ? documentId : null,
        chapter_id: isValidUuid(chapterId) ? chapterId : null,
        conversation_id: isValidUuid(conversationId) ? conversationId : null,
        message_id: isValidUuid(messageId) ? messageId : null,
        source_excerpt: cleanString(sourceExcerpt, 1000),
        metadata: metadata && typeof metadata === 'object' ? metadata : {},
      })
      .select('*')
      .single();

    handleDbError(error, 'Unable to save source reference.');
    return data;
  }

  async function listSourceReferences({ userId, projectId, entityType, entityId }) {
    const supabase = requireClient();
    const { data, error } = await supabase
      .from('story_source_references')
      .select('*')
      .eq('user_id', userId)
      .eq('project_id', projectId)
      .eq('entity_type', entityType)
      .eq('entity_id', entityId)
      .order('created_at', { ascending: false });

    handleDbError(error, 'Unable to load source references.');
    return data ?? [];
  }

  // ==========================================================================
  // CHARACTERS
  // ==========================================================================
  async function listCharacters({ userId, projectId, q = '', role = '' }) {
    await verifyProjectOwnership({ userId, projectId });
    const supabase = requireClient();
    const { data, error } = await supabase
      .from('story_characters')
      .select('*')
      .eq('user_id', userId)
      .eq('project_id', projectId)
      .order('name', { ascending: true });

    handleDbError(error, 'Unable to list characters.');
    let rows = data ?? [];
    const term = cleanString(q, 120).toLowerCase();
    if (term) {
      rows = rows.filter(
        (c) =>
          c.name.toLowerCase().includes(term) ||
          (c.aliases || []).some((a) => a.toLowerCase().includes(term)) ||
          (c.role || '').toLowerCase().includes(term) ||
          (c.description || '').toLowerCase().includes(term),
      );
    }
    if (role && role !== 'all') {
      const r = role.toLowerCase();
      rows = rows.filter((c) => (c.role || '').toLowerCase() === r);
    }
    return { characters: rows };
  }

  async function createCharacter({ userId, projectId, payload = {} }) {
    await verifyProjectOwnership({ userId, projectId });
    const name = cleanString(payload.name, 160);
    if (!name) {
      throw new StoryError('Character name is required.', {
        status: 400,
        code: 'INVALID_CHARACTER_NAME',
      });
    }

    const aliases = cleanAliases(payload.aliases);
    const { characters: existing } = await listCharacters({ userId, projectId });
    const duplicateWarning = findDuplicateCharacter(name, existing, aliases);

    if (payload.firstAppearanceChapterId) {
      await verifyEntityInProject({
        table: 'chapters',
        id: payload.firstAppearanceChapterId,
        userId,
        projectId,
        label: 'first appearance chapter',
      });
    }
    if (payload.lastAppearanceChapterId) {
      await verifyEntityInProject({
        table: 'chapters',
        id: payload.lastAppearanceChapterId,
        userId,
        projectId,
        label: 'last appearance chapter',
      });
    }

    const supabase = requireClient();
    const { data, error } = await supabase
      .from('story_characters')
      .insert({
        user_id: userId,
        project_id: projectId,
        name,
        aliases,
        role: cleanString(payload.role, 80),
        description: cleanString(payload.description, 4000),
        personality: cleanString(payload.personality, 2000),
        background: cleanString(payload.background, 4000),
        appearance: cleanString(payload.appearance, 2000),
        status: cleanString(payload.status, 60) || 'active',
        first_appearance_chapter_id: payload.firstAppearanceChapterId || null,
        last_appearance_chapter_id: payload.lastAppearanceChapterId || null,
        metadata: payload.metadata && typeof payload.metadata === 'object' ? payload.metadata : {},
      })
      .select('*')
      .single();

    handleDbError(error, 'Unable to create character.');
    return { character: data, duplicateWarning };
  }

  async function getCharacter({ userId, characterId }) {
    if (!isValidUuid(characterId)) {
      throw new StoryError('Invalid character identifier.', { status: 400, code: 'INVALID_ID' });
    }
    const supabase = requireClient();
    const { data, error } = await supabase
      .from('story_characters')
      .select('*')
      .eq('id', characterId.trim())
      .eq('user_id', userId)
      .maybeSingle();

    handleDbError(error, 'Unable to load character.');
    if (!data) {
      throw new StoryError('Character not found.', { status: 404, code: 'CHARACTER_NOT_FOUND' });
    }

    const sources = await listSourceReferences({
      userId,
      projectId: data.project_id,
      entityType: 'character',
      entityId: data.id,
    });
    return { character: data, sources };
  }

  async function updateCharacter({ userId, characterId, updates = {} }) {
    const { character: existing } = await getCharacter({ userId, characterId });
    const patch = {};

    if (updates.name !== undefined) {
      const name = cleanString(updates.name, 160);
      if (!name) {
        throw new StoryError('Character name cannot be empty.', {
          status: 400,
          code: 'INVALID_CHARACTER_NAME',
        });
      }
      patch.name = name;
    }
    if (updates.aliases !== undefined) patch.aliases = cleanAliases(updates.aliases);
    if (updates.role !== undefined) patch.role = cleanString(updates.role, 80);
    if (updates.description !== undefined) patch.description = cleanString(updates.description, 4000);
    if (updates.personality !== undefined) patch.personality = cleanString(updates.personality, 2000);
    if (updates.background !== undefined) patch.background = cleanString(updates.background, 4000);
    if (updates.appearance !== undefined) patch.appearance = cleanString(updates.appearance, 2000);
    if (updates.status !== undefined) patch.status = cleanString(updates.status, 60) || 'active';
    if (updates.firstAppearanceChapterId !== undefined) {
      if (updates.firstAppearanceChapterId) {
        await verifyEntityInProject({
          table: 'chapters',
          id: updates.firstAppearanceChapterId,
          userId,
          projectId: existing.project_id,
          label: 'first appearance chapter',
        });
      }
      patch.first_appearance_chapter_id = updates.firstAppearanceChapterId || null;
    }
    if (updates.lastAppearanceChapterId !== undefined) {
      if (updates.lastAppearanceChapterId) {
        await verifyEntityInProject({
          table: 'chapters',
          id: updates.lastAppearanceChapterId,
          userId,
          projectId: existing.project_id,
          label: 'last appearance chapter',
        });
      }
      patch.last_appearance_chapter_id = updates.lastAppearanceChapterId || null;
    }
    if (updates.metadata !== undefined && updates.metadata && typeof updates.metadata === 'object') {
      patch.metadata = updates.metadata;
    }

    if (Object.keys(patch).length === 0) return existing;
    patch.updated_at = new Date().toISOString();

    const supabase = requireClient();
    const { data, error } = await supabase
      .from('story_characters')
      .update(patch)
      .eq('id', existing.id)
      .eq('user_id', userId)
      .select('*')
      .single();

    handleDbError(error, 'Unable to update character.');
    return data;
  }

  async function deleteCharacter({ userId, characterId }) {
    const { character: existing } = await getCharacter({ userId, characterId });
    const supabase = requireClient();
    const { error } = await supabase
      .from('story_characters')
      .delete()
      .eq('id', existing.id)
      .eq('user_id', userId);

    handleDbError(error, 'Unable to delete character.');
    return { deleted: true, id: existing.id };
  }

  // ==========================================================================
  // CHARACTER RELATIONSHIPS
  // ==========================================================================
  async function listRelationships({ userId, projectId }) {
    await verifyProjectOwnership({ userId, projectId });
    const supabase = requireClient();
    const { data, error } = await supabase
      .from('story_character_relationships')
      .select('*')
      .eq('user_id', userId)
      .eq('project_id', projectId)
      .order('updated_at', { ascending: false });

    handleDbError(error, 'Unable to list character relationships.');
    return { relationships: data ?? [] };
  }

  async function createRelationship({ userId, projectId, payload = {} }) {
    await verifyProjectOwnership({ userId, projectId });
    const charAId = payload.characterAId || payload.character_a_id;
    const charBId = payload.characterBId || payload.character_b_id;
    if (!isValidUuid(charAId) || !isValidUuid(charBId)) {
      throw new StoryError('Both characterAId and characterBId must be valid UUIDs.', {
        status: 400,
        code: 'INVALID_CHARACTER_ID',
      });
    }
    if (charAId.trim() === charBId.trim()) {
      throw new StoryError('A character cannot have a relationship with themselves.', {
        status: 400,
        code: 'SELF_RELATIONSHIP_FORBIDDEN',
      });
    }

    // Strict same-project verification for both characters
    await verifyEntityInProject({
      table: 'story_characters',
      id: charAId,
      userId,
      projectId,
      label: 'character A',
    });
    await verifyEntityInProject({
      table: 'story_characters',
      id: charBId,
      userId,
      projectId,
      label: 'character B',
    });

    const relType = cleanString(payload.relationshipType || payload.relationship_type, 80);
    if (!relType) {
      throw new StoryError('relationshipType is required.', {
        status: 400,
        code: 'INVALID_RELATIONSHIP_TYPE',
      });
    }

    const status = RELATIONSHIP_STATUSES.includes(payload.status) ? payload.status : 'current';
    if (payload.chapterId) {
      await verifyEntityInProject({
        table: 'chapters',
        id: payload.chapterId,
        userId,
        projectId,
        label: 'chapter',
      });
    }
    if (payload.eventId) {
      await verifyEntityInProject({
        table: 'story_events',
        id: payload.eventId,
        userId,
        projectId,
        label: 'event',
      });
    }

    const supabase = requireClient();
    const { data, error } = await supabase
      .from('story_character_relationships')
      .insert({
        user_id: userId,
        project_id: projectId,
        character_a_id: charAId.trim(),
        character_b_id: charBId.trim(),
        relationship_type: relType,
        description: cleanString(payload.description, 2000),
        status,
        source_reference: cleanString(payload.sourceReference || payload.source_reference, 300),
        chapter_id: payload.chapterId || null,
        event_id: payload.eventId || null,
        metadata: payload.metadata && typeof payload.metadata === 'object' ? payload.metadata : {},
      })
      .select('*')
      .single();

    handleDbError(error, 'Unable to create relationship.');
    return data;
  }

  async function updateRelationship({ userId, relationshipId, updates = {} }) {
    if (!isValidUuid(relationshipId)) {
      throw new StoryError('Invalid relationship identifier.', { status: 400, code: 'INVALID_ID' });
    }
    const supabase = requireClient();
    const { data: existing, error: loadErr } = await supabase
      .from('story_character_relationships')
      .select('*')
      .eq('id', relationshipId.trim())
      .eq('user_id', userId)
      .maybeSingle();

    handleDbError(loadErr, 'Unable to load relationship.');
    if (!existing) {
      throw new StoryError('Relationship not found.', { status: 404, code: 'NOT_FOUND' });
    }

    const patch = {};
    if (updates.relationshipType !== undefined) {
      const rt = cleanString(updates.relationshipType, 80);
      if (!rt) throw new StoryError('relationshipType cannot be empty.', { status: 400 });
      patch.relationship_type = rt;
    }
    if (updates.description !== undefined) patch.description = cleanString(updates.description, 2000);
    if (updates.status !== undefined && RELATIONSHIP_STATUSES.includes(updates.status)) {
      patch.status = updates.status;
    }
    if (updates.sourceReference !== undefined) {
      patch.source_reference = cleanString(updates.sourceReference, 300);
    }
    if (updates.metadata !== undefined && updates.metadata && typeof updates.metadata === 'object') {
      patch.metadata = updates.metadata;
    }

    if (Object.keys(patch).length === 0) return existing;
    patch.updated_at = new Date().toISOString();

    const { data, error } = await supabase
      .from('story_character_relationships')
      .update(patch)
      .eq('id', existing.id)
      .eq('user_id', userId)
      .select('*')
      .single();

    handleDbError(error, 'Unable to update relationship.');
    return data;
  }

  async function deleteRelationship({ userId, relationshipId }) {
    if (!isValidUuid(relationshipId)) {
      throw new StoryError('Invalid relationship identifier.', { status: 400, code: 'INVALID_ID' });
    }
    const supabase = requireClient();
    const { data, error } = await supabase
      .from('story_character_relationships')
      .delete()
      .eq('id', relationshipId.trim())
      .eq('user_id', userId)
      .select('id')
      .maybeSingle();

    handleDbError(error, 'Unable to delete relationship.');
    if (!data) throw new StoryError('Relationship not found.', { status: 404, code: 'NOT_FOUND' });
    return { deleted: true, id: data.id };
  }

  // ==========================================================================
  // LOCATIONS (hierarchical via parent_location_id)
  // ==========================================================================
  async function listLocations({ userId, projectId }) {
    await verifyProjectOwnership({ userId, projectId });
    const supabase = requireClient();
    const { data, error } = await supabase
      .from('story_locations')
      .select('*')
      .eq('user_id', userId)
      .eq('project_id', projectId)
      .order('name', { ascending: true });

    handleDbError(error, 'Unable to list locations.');
    return { locations: data ?? [] };
  }

  async function createLocation({ userId, projectId, payload = {} }) {
    await verifyProjectOwnership({ userId, projectId });
    const name = cleanString(payload.name, 160);
    if (!name) {
      throw new StoryError('Location name is required.', {
        status: 400,
        code: 'INVALID_LOCATION_NAME',
      });
    }

    const { locations: existing } = await listLocations({ userId, projectId });
    const duplicateWarning = findDuplicateLocation(name, existing);

    const parentId = payload.parentLocationId || payload.parent_location_id || null;
    if (parentId) {
      await verifyEntityInProject({
        table: 'story_locations',
        id: parentId,
        userId,
        projectId,
        label: 'parent location',
      });
    }

    const supabase = requireClient();
    const { data, error } = await supabase
      .from('story_locations')
      .insert({
        user_id: userId,
        project_id: projectId,
        name,
        location_type: cleanString(payload.locationType || payload.location_type, 80) || 'location',
        description: cleanString(payload.description, 4000),
        parent_location_id: parentId,
        metadata: payload.metadata && typeof payload.metadata === 'object' ? payload.metadata : {},
      })
      .select('*')
      .single();

    handleDbError(error, 'Unable to create location.');
    return { location: data, duplicateWarning };
  }

  async function updateLocation({ userId, locationId, updates = {} }) {
    if (!isValidUuid(locationId)) {
      throw new StoryError('Invalid location identifier.', { status: 400, code: 'INVALID_ID' });
    }
    const supabase = requireClient();
    const { data: existing, error: loadErr } = await supabase
      .from('story_locations')
      .select('*')
      .eq('id', locationId.trim())
      .eq('user_id', userId)
      .maybeSingle();

    handleDbError(loadErr, 'Unable to load location.');
    if (!existing) throw new StoryError('Location not found.', { status: 404, code: 'NOT_FOUND' });

    const patch = {};
    if (updates.name !== undefined) {
      const n = cleanString(updates.name, 160);
      if (!n) throw new StoryError('Location name cannot be empty.', { status: 400 });
      patch.name = n;
    }
    if (updates.locationType !== undefined) {
      patch.location_type = cleanString(updates.locationType, 80) || 'location';
    }
    if (updates.description !== undefined) patch.description = cleanString(updates.description, 4000);
    if (updates.parentLocationId !== undefined) {
      const parentId = updates.parentLocationId || null;
      if (parentId === existing.id) {
        throw new StoryError('A location cannot be its own parent.', { status: 400 });
      }
      if (parentId) {
        await verifyEntityInProject({
          table: 'story_locations',
          id: parentId,
          userId,
          projectId: existing.project_id,
          label: 'parent location',
        });
      }
      patch.parent_location_id = parentId;
    }

    if (Object.keys(patch).length === 0) return existing;
    patch.updated_at = new Date().toISOString();

    const { data, error } = await supabase
      .from('story_locations')
      .update(patch)
      .eq('id', existing.id)
      .eq('user_id', userId)
      .select('*')
      .single();

    handleDbError(error, 'Unable to update location.');
    return data;
  }

  async function deleteLocation({ userId, locationId }) {
    if (!isValidUuid(locationId)) {
      throw new StoryError('Invalid location identifier.', { status: 400, code: 'INVALID_ID' });
    }
    const supabase = requireClient();
    const { data, error } = await supabase
      .from('story_locations')
      .delete()
      .eq('id', locationId.trim())
      .eq('user_id', userId)
      .select('id')
      .maybeSingle();

    handleDbError(error, 'Unable to delete location.');
    if (!data) throw new StoryError('Location not found.', { status: 404, code: 'NOT_FOUND' });
    return { deleted: true, id: data.id };
  }

  // ==========================================================================
  // TIMELINE EVENTS (chronological_order decoupled from chapter numbering)
  // ==========================================================================
  async function listEvents({ userId, projectId }) {
    await verifyProjectOwnership({ userId, projectId });
    const supabase = requireClient();
    const { data, error } = await supabase
      .from('story_events')
      .select('*')
      .eq('user_id', userId)
      .eq('project_id', projectId)
      .order('chronological_order', { ascending: true });

    handleDbError(error, 'Unable to list story events.');
    return { events: data ?? [] };
  }

  async function getEvent({ userId, eventId }) {
    if (!isValidUuid(eventId)) {
      throw new StoryError('Invalid event identifier.', { status: 400, code: 'INVALID_ID' });
    }
    const supabase = requireClient();
    const { data, error } = await supabase
      .from('story_events')
      .select('*')
      .eq('id', eventId.trim())
      .eq('user_id', userId)
      .maybeSingle();

    handleDbError(error, 'Unable to load event.');
    if (!data) throw new StoryError('Event not found.', { status: 404, code: 'NOT_FOUND' });
    return data;
  }

  async function createEvent({ userId, projectId, payload = {} }) {
    await verifyProjectOwnership({ userId, projectId });
    const title = cleanString(payload.title, 200);
    if (!title) {
      throw new StoryError('Event title is required.', { status: 400, code: 'INVALID_TITLE' });
    }

    const chapterId = payload.chapterId || payload.chapter_id || null;
    const locationId = payload.locationId || payload.location_id || null;
    if (chapterId) {
      await verifyEntityInProject({
        table: 'chapters',
        id: chapterId,
        userId,
        projectId,
        label: 'chapter',
      });
    }
    if (locationId) {
      await verifyEntityInProject({
        table: 'story_locations',
        id: locationId,
        userId,
        projectId,
        label: 'location',
      });
    }

    const participantIds = Array.isArray(payload.participantCharacterIds)
      ? payload.participantCharacterIds.filter(isValidUuid)
      : [];

    const orderNum = Number.parseInt(
      payload.chronologicalOrder ?? payload.chronological_order ?? 0,
      10,
    );

    const supabase = requireClient();
    const { data, error } = await supabase
      .from('story_events')
      .insert({
        user_id: userId,
        project_id: projectId,
        title,
        description: cleanString(payload.description, 4000),
        event_type: EVENT_TYPES.includes(payload.eventType || payload.event_type)
          ? payload.eventType || payload.event_type
          : 'plot_development',
        story_date: cleanString(payload.storyDate || payload.story_date, 120),
        date_precision: DATE_PRECISIONS.includes(payload.datePrecision || payload.date_precision)
          ? payload.datePrecision || payload.date_precision
          : payload.storyDate
            ? 'approximate'
            : 'unknown',
        chronological_order: Number.isNaN(orderNum) ? 0 : orderNum,
        chapter_id: chapterId,
        location_id: locationId,
        participant_character_ids: participantIds,
        status: EVENT_STATUSES.includes(payload.status) ? payload.status : 'confirmed',
        metadata: payload.metadata && typeof payload.metadata === 'object' ? payload.metadata : {},
      })
      .select('*')
      .single();

    handleDbError(error, 'Unable to create story event.');
    return data;
  }

  async function updateEvent({ userId, eventId, updates = {} }) {
    const existing = await getEvent({ userId, eventId });
    const patch = {};

    if (updates.title !== undefined) {
      const t = cleanString(updates.title, 200);
      if (!t) throw new StoryError('Event title cannot be empty.', { status: 400 });
      patch.title = t;
    }
    if (updates.description !== undefined) patch.description = cleanString(updates.description, 4000);
    if (updates.eventType !== undefined && EVENT_TYPES.includes(updates.eventType)) {
      patch.event_type = updates.eventType;
    }
    if (updates.storyDate !== undefined) patch.story_date = cleanString(updates.storyDate, 120);
    if (updates.datePrecision !== undefined && DATE_PRECISIONS.includes(updates.datePrecision)) {
      patch.date_precision = updates.datePrecision;
    }
    if (updates.chronologicalOrder !== undefined) {
      const n = Number.parseInt(updates.chronologicalOrder, 10);
      if (!Number.isNaN(n)) patch.chronological_order = n;
    }
    if (updates.chapterId !== undefined) {
      if (updates.chapterId) {
        await verifyEntityInProject({
          table: 'chapters',
          id: updates.chapterId,
          userId,
          projectId: existing.project_id,
          label: 'chapter',
        });
      }
      patch.chapter_id = updates.chapterId || null;
    }
    if (updates.locationId !== undefined) {
      if (updates.locationId) {
        await verifyEntityInProject({
          table: 'story_locations',
          id: updates.locationId,
          userId,
          projectId: existing.project_id,
          label: 'location',
        });
      }
      patch.location_id = updates.locationId || null;
    }
    if (updates.participantCharacterIds !== undefined && Array.isArray(updates.participantCharacterIds)) {
      patch.participant_character_ids = updates.participantCharacterIds.filter(isValidUuid);
    }
    if (updates.status !== undefined && EVENT_STATUSES.includes(updates.status)) {
      patch.status = updates.status;
    }

    if (Object.keys(patch).length === 0) return existing;
    patch.updated_at = new Date().toISOString();

    const supabase = requireClient();
    const { data, error } = await supabase
      .from('story_events')
      .update(patch)
      .eq('id', existing.id)
      .eq('user_id', userId)
      .select('*')
      .single();

    handleDbError(error, 'Unable to update story event.');
    return data;
  }

  async function deleteEvent({ userId, eventId }) {
    const existing = await getEvent({ userId, eventId });
    const supabase = requireClient();
    const { error } = await supabase
      .from('story_events')
      .delete()
      .eq('id', existing.id)
      .eq('user_id', userId);

    handleDbError(error, 'Unable to delete story event.');
    return { deleted: true, id: existing.id };
  }

  // ==========================================================================
  // STORY FACTS
  // ==========================================================================
  async function listFacts({ userId, projectId, status = null, category = null, q = '' }) {
    await verifyProjectOwnership({ userId, projectId });
    const supabase = requireClient();
    let query = supabase
      .from('story_facts')
      .select('*')
      .eq('user_id', userId)
      .eq('project_id', projectId)
      .order('updated_at', { ascending: false });

    if (status && FACT_STATUSES.includes(status)) query = query.eq('status', status);
    if (category && FACT_CATEGORIES.includes(category)) query = query.eq('category', category);

    const { data, error } = await query;
    handleDbError(error, 'Unable to list story facts.');
    let rows = data ?? [];
    const term = cleanString(q, 120).toLowerCase();
    if (term) {
      rows = rows.filter(
        (f) =>
          f.fact.toLowerCase().includes(term) ||
          (f.category || '').toLowerCase().includes(term) ||
          (f.source_reference || '').toLowerCase().includes(term),
      );
    }
    return { facts: rows };
  }

  async function createFact({ userId, projectId, payload = {} }) {
    await verifyProjectOwnership({ userId, projectId });
    const factText = cleanString(payload.fact, 2000);
    if (!factText) {
      throw new StoryError('Fact text is required.', { status: 400, code: 'INVALID_FACT' });
    }

    const supabase = requireClient();
    const { data, error } = await supabase
      .from('story_facts')
      .insert({
        user_id: userId,
        project_id: projectId,
        category: FACT_CATEGORIES.includes(payload.category)
          ? payload.category
          : 'continuity_detail',
        subject_type: FACT_SUBJECT_TYPES.includes(payload.subjectType || payload.subject_type)
          ? payload.subjectType || payload.subject_type
          : 'project',
        subject_id: isValidUuid(payload.subjectId || payload.subject_id)
          ? (payload.subjectId || payload.subject_id).trim()
          : null,
        fact: factText,
        status: FACT_STATUSES.includes(payload.status) ? payload.status : 'approved',
        confidence: Math.max(0, Math.min(1, Number(payload.confidence ?? 1.0) || 1.0)),
        evidence_type: FACT_EVIDENCE_TYPES.includes(payload.evidenceType || payload.evidence_type)
          ? payload.evidenceType || payload.evidence_type
          : 'user_stated',
        source_reference: cleanString(payload.sourceReference || payload.source_reference, 300),
        metadata: payload.metadata && typeof payload.metadata === 'object' ? payload.metadata : {},
      })
      .select('*')
      .single();

    handleDbError(error, 'Unable to create story fact.');
    return data;
  }

  async function updateFact({ userId, factId, updates = {} }) {
    if (!isValidUuid(factId)) {
      throw new StoryError('Invalid fact identifier.', { status: 400, code: 'INVALID_ID' });
    }
    const supabase = requireClient();
    const { data: existing, error: loadErr } = await supabase
      .from('story_facts')
      .select('*')
      .eq('id', factId.trim())
      .eq('user_id', userId)
      .maybeSingle();

    handleDbError(loadErr, 'Unable to load story fact.');
    if (!existing) throw new StoryError('Story fact not found.', { status: 404, code: 'NOT_FOUND' });

    const patch = {};
    if (updates.fact !== undefined) {
      const f = cleanString(updates.fact, 2000);
      if (!f) throw new StoryError('Fact text cannot be empty.', { status: 400 });
      patch.fact = f;
    }
    if (updates.category !== undefined && FACT_CATEGORIES.includes(updates.category)) {
      patch.category = updates.category;
    }
    if (updates.status !== undefined && FACT_STATUSES.includes(updates.status)) {
      patch.status = updates.status;
    }
    if (updates.sourceReference !== undefined) {
      patch.source_reference = cleanString(updates.sourceReference, 300);
    }

    if (Object.keys(patch).length === 0) return existing;
    patch.updated_at = new Date().toISOString();

    const { data, error } = await supabase
      .from('story_facts')
      .update(patch)
      .eq('id', existing.id)
      .eq('user_id', userId)
      .select('*')
      .single();

    handleDbError(error, 'Unable to update story fact.');
    return data;
  }

  async function deleteFact({ userId, factId }) {
    if (!isValidUuid(factId)) {
      throw new StoryError('Invalid fact identifier.', { status: 400, code: 'INVALID_ID' });
    }
    const supabase = requireClient();
    const { data, error } = await supabase
      .from('story_facts')
      .delete()
      .eq('id', factId.trim())
      .eq('user_id', userId)
      .select('id')
      .maybeSingle();

    handleDbError(error, 'Unable to delete story fact.');
    if (!data) throw new StoryError('Story fact not found.', { status: 404, code: 'NOT_FOUND' });
    return { deleted: true, id: data.id };
  }

  return {
    verifyProjectOwnership,
    addSourceReference,
    listSourceReferences,
    listCharacters,
    createCharacter,
    getCharacter,
    updateCharacter,
    deleteCharacter,
    listRelationships,
    createRelationship,
    updateRelationship,
    deleteRelationship,
    listLocations,
    createLocation,
    updateLocation,
    deleteLocation,
    listEvents,
    getEvent,
    createEvent,
    updateEvent,
    deleteEvent,
    listFacts,
    createFact,
    updateFact,
    deleteFact,
  };
}

export const defaultStoryService = createStoryService();
