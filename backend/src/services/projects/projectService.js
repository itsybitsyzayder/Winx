// Persistent project and project-conversation management service (Supabase PostgreSQL).
// Every operation requires verified `userId` from `req.user.id` (never client-supplied)
// because the backend Supabase service-role client bypasses RLS.
import { getSupabase } from '../../config/supabase.js';
import { isValidUuid } from '../conversations/conversationService.js';

export const MAX_PROJECT_NAME_LENGTH = 120;
export const MAX_PROJECT_DESCRIPTION_LENGTH = 1000;
export const MAX_PROJECT_INSTRUCTIONS_LENGTH = 16000;
export const DEFAULT_PROJECT_LIMIT = 50;
export const MAX_PROJECT_LIMIT = 100;

const PROJECT_COLUMNS =
  'id, user_id, name, description, instructions, instructions_enabled, created_at, updated_at, archived_at, metadata';
const CONVERSATION_COLUMNS =
  'id, project_id, title, title_is_custom, created_at, updated_at, last_message_at, archived_at, metadata';

export class ProjectError extends Error {
  constructor(message, { status = 500, code = 'PROJECT_ERROR' } = {}) {
    super(message);
    this.name = 'ProjectError';
    this.status = status;
    this.code = code;
  }
}

export function validateProjectName(rawName) {
  if (typeof rawName !== 'string') {
    throw new ProjectError('Project name must be a string.', {
      status: 400,
      code: 'INVALID_PROJECT_NAME',
    });
  }
  const cleaned = rawName.replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    throw new ProjectError('Project name cannot be empty.', {
      status: 400,
      code: 'EMPTY_PROJECT_NAME',
    });
  }
  if (cleaned.length > MAX_PROJECT_NAME_LENGTH) {
    throw new ProjectError(
      `Project name cannot exceed ${MAX_PROJECT_NAME_LENGTH} characters.`,
      { status: 400, code: 'PROJECT_NAME_TOO_LONG' },
    );
  }
  return cleaned;
}

export function validateProjectDescription(rawDescription) {
  if (rawDescription === undefined || rawDescription === null) return '';
  if (typeof rawDescription !== 'string') {
    throw new ProjectError('Project description must be a string.', {
      status: 400,
      code: 'INVALID_PROJECT_DESCRIPTION',
    });
  }
  const trimmed = rawDescription.trim();
  if (trimmed.length > MAX_PROJECT_DESCRIPTION_LENGTH) {
    throw new ProjectError(
      `Project description cannot exceed ${MAX_PROJECT_DESCRIPTION_LENGTH} characters.`,
      { status: 400, code: 'PROJECT_DESCRIPTION_TOO_LONG' },
    );
  }
  return trimmed;
}

export function validateProjectInstructions(rawInstructions) {
  if (rawInstructions === undefined || rawInstructions === null) return '';
  if (typeof rawInstructions !== 'string') {
    throw new ProjectError('Project instructions must be a string.', {
      status: 400,
      code: 'INVALID_PROJECT_INSTRUCTIONS',
    });
  }
  const trimmed = rawInstructions.trim();
  if (trimmed.length > MAX_PROJECT_INSTRUCTIONS_LENGTH) {
    throw new ProjectError(
      `Project instructions cannot exceed ${MAX_PROJECT_INSTRUCTIONS_LENGTH.toLocaleString()} characters.`,
      { status: 400, code: 'PROJECT_INSTRUCTIONS_TOO_LONG' },
    );
  }
  return trimmed;
}

function parsePagination(rawLimit, rawOffset, defaultLimit, maxLimit) {
  const limit =
    rawLimit === undefined || rawLimit === ''
      ? defaultLimit
      : Number.parseInt(String(rawLimit), 10);
  const offset =
    rawOffset === undefined || rawOffset === '' ? 0 : Number.parseInt(String(rawOffset), 10);

  if (Number.isNaN(limit) || limit < 1 || limit > maxLimit) {
    throw new ProjectError(`limit must be an integer between 1 and ${maxLimit}.`, {
      status: 400,
      code: 'INVALID_PAGINATION',
    });
  }
  if (Number.isNaN(offset) || offset < 0) {
    throw new ProjectError('offset must be a non-negative integer.', {
      status: 400,
      code: 'INVALID_PAGINATION',
    });
  }
  return { limit, offset };
}

function handleDbError(error, fallbackMessage) {
  if (!error) return;
  if (error.code === '42P01' || error.code === '42703') {
    throw new ProjectError(
      'Project tables are not initialized yet. Apply supabase/migrations/0004_projects.sql.',
      { status: 503, code: 'SCHEMA_NOT_READY' },
    );
  }
  throw new ProjectError(fallbackMessage, { status: 500, code: 'DATABASE_ERROR' });
}

export function createProjectService({ getClient = () => getSupabase() } = {}) {
  function requireClient() {
    try {
      return getClient();
    } catch {
      throw new ProjectError('Database service is not configured on the server.', {
        status: 503,
        code: 'DATABASE_NOT_CONFIGURED',
      });
    }
  }

  function requireValidProjectId(projectId) {
    if (!isValidUuid(projectId)) {
      throw new ProjectError('Invalid project identifier.', {
        status: 400,
        code: 'INVALID_PROJECT_ID',
      });
    }
    return projectId.trim();
  }

  function requireValidConversationId(conversationId) {
    if (!isValidUuid(conversationId)) {
      throw new ProjectError('Invalid conversation identifier.', {
        status: 400,
        code: 'INVALID_CONVERSATION_ID',
      });
    }
    return conversationId.trim();
  }

  async function createProject({
    userId,
    name,
    description = '',
    instructions = '',
    instructionsEnabled = true,
    metadata = {},
  }) {
    const supabase = requireClient();
    const validName = validateProjectName(name);
    const validDescription = validateProjectDescription(description);
    const validInstructions = validateProjectInstructions(instructions);

    const { data, error } = await supabase
      .from('projects')
      .insert({
        user_id: userId,
        name: validName,
        description: validDescription,
        instructions: validInstructions,
        instructions_enabled: typeof instructionsEnabled === 'boolean' ? instructionsEnabled : true,
        metadata: metadata && typeof metadata === 'object' ? metadata : {},
      })
      .select(PROJECT_COLUMNS)
      .single();

    handleDbError(error, 'Unable to create project.');
    return data;
  }

  async function listProjects({
    userId,
    archived = 'false',
    limit: rawLimit,
    offset: rawOffset,
  }) {
    const supabase = requireClient();
    const { limit, offset } = parsePagination(
      rawLimit,
      rawOffset,
      DEFAULT_PROJECT_LIMIT,
      MAX_PROJECT_LIMIT,
    );

    let query = supabase
      .from('projects')
      .select(PROJECT_COLUMNS, { count: 'exact' })
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (archived === 'true' || archived === true) {
      query = query.not('archived_at', 'is', null);
    } else if (archived !== 'all') {
      query = query.is('archived_at', null);
    }

    const { data, error, count } = await query;
    handleDbError(error, 'Unable to list projects.');

    return {
      projects: data ?? [],
      pagination: {
        limit,
        offset,
        total: typeof count === 'number' ? count : (data?.length ?? 0),
        hasMore: typeof count === 'number' ? offset + (data?.length ?? 0) < count : false,
      },
    };
  }

  async function getProject({ userId, projectId }) {
    const supabase = requireClient();
    const id = requireValidProjectId(projectId);

    const { data, error } = await supabase
      .from('projects')
      .select(PROJECT_COLUMNS)
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle();

    handleDbError(error, 'Unable to retrieve project.');
    if (!data) {
      throw new ProjectError('Project not found.', {
        status: 404,
        code: 'PROJECT_NOT_FOUND',
      });
    }
    return data;
  }

  async function updateProject({
    userId,
    projectId,
    name,
    description,
    instructions,
    instructionsEnabled,
    metadata,
  }) {
    const supabase = requireClient();
    const id = requireValidProjectId(projectId);
    const updates = {};

    if (name !== undefined) updates.name = validateProjectName(name);
    if (description !== undefined) updates.description = validateProjectDescription(description);
    if (instructions !== undefined) updates.instructions = validateProjectInstructions(instructions);
    if (instructionsEnabled !== undefined) {
      if (typeof instructionsEnabled !== 'boolean') {
        throw new ProjectError('instructionsEnabled must be a boolean.', {
          status: 400,
          code: 'INVALID_INSTRUCTIONS_ENABLED',
        });
      }
      updates.instructions_enabled = instructionsEnabled;
    }
    if (metadata !== undefined && metadata !== null && typeof metadata === 'object') {
      updates.metadata = metadata;
    }

    if (Object.keys(updates).length === 0) {
      throw new ProjectError('At least one updatable project field is required.', {
        status: 400,
        code: 'EMPTY_UPDATE',
      });
    }

    const { data, error } = await supabase
      .from('projects')
      .update(updates)
      .eq('id', id)
      .eq('user_id', userId)
      .select(PROJECT_COLUMNS)
      .maybeSingle();

    handleDbError(error, 'Unable to update project.');
    if (!data) {
      throw new ProjectError('Project not found.', {
        status: 404,
        code: 'PROJECT_NOT_FOUND',
      });
    }
    return data;
  }

  async function archiveProject({ userId, projectId }) {
    const supabase = requireClient();
    const id = requireValidProjectId(projectId);

    const { data, error } = await supabase
      .from('projects')
      .update({ archived_at: new Date().toISOString() })
      .eq('id', id)
      .eq('user_id', userId)
      .select(PROJECT_COLUMNS)
      .maybeSingle();

    handleDbError(error, 'Unable to archive project.');
    if (!data) {
      throw new ProjectError('Project not found.', {
        status: 404,
        code: 'PROJECT_NOT_FOUND',
      });
    }
    return data;
  }

  async function restoreProject({ userId, projectId }) {
    const supabase = requireClient();
    const id = requireValidProjectId(projectId);

    const { data, error } = await supabase
      .from('projects')
      .update({ archived_at: null })
      .eq('id', id)
      .eq('user_id', userId)
      .select(PROJECT_COLUMNS)
      .maybeSingle();

    handleDbError(error, 'Unable to restore project.');
    if (!data) {
      throw new ProjectError('Project not found.', {
        status: 404,
        code: 'PROJECT_NOT_FOUND',
      });
    }
    return data;
  }

  async function deleteProject({ userId, projectId }) {
    const supabase = requireClient();
    const id = requireValidProjectId(projectId);

    // Explicitly verify ownership first.
    await getProject({ userId, projectId: id });

    // Preserve conversations by setting project_id = null (also enforced by ON DELETE SET NULL).
    const { error: detachError } = await supabase
      .from('conversations')
      .update({ project_id: null })
      .eq('project_id', id)
      .eq('user_id', userId);
    handleDbError(detachError, 'Unable to detach project conversations.');

    const { data, error } = await supabase
      .from('projects')
      .delete()
      .eq('id', id)
      .eq('user_id', userId)
      .select('id')
      .maybeSingle();

    handleDbError(error, 'Unable to delete project.');
    if (!data) {
      throw new ProjectError('Project not found.', {
        status: 404,
        code: 'PROJECT_NOT_FOUND',
      });
    }
    return { deleted: true, id: data.id, preservedConversations: true };
  }

  async function listProjectConversations({
    userId,
    projectId,
    archived = 'false',
    limit: rawLimit,
    offset: rawOffset,
  }) {
    const supabase = requireClient();
    const id = requireValidProjectId(projectId);

    // Ensure the project exists and belongs to the verified owner.
    await getProject({ userId, projectId: id });

    const { limit, offset } = parsePagination(rawLimit, rawOffset, 50, 100);

    let query = supabase
      .from('conversations')
      .select(CONVERSATION_COLUMNS, { count: 'exact' })
      .eq('user_id', userId)
      .eq('project_id', id)
      .order('last_message_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (archived === 'true' || archived === true) {
      query = query.not('archived_at', 'is', null);
    } else if (archived !== 'all') {
      query = query.is('archived_at', null);
    }

    const { data, error, count } = await query;
    handleDbError(error, 'Unable to list project conversations.');

    return {
      conversations: data ?? [],
      pagination: {
        limit,
        offset,
        total: typeof count === 'number' ? count : (data?.length ?? 0),
        hasMore: typeof count === 'number' ? offset + (data?.length ?? 0) < count : false,
      },
    };
  }

  async function assignConversationToProject({ userId, conversationId, projectId }) {
    const supabase = requireClient();
    const convId = requireValidConversationId(conversationId);

    let targetProjectId = null;
    if (projectId !== null && projectId !== undefined && projectId !== '') {
      targetProjectId = requireValidProjectId(projectId);
      // Verify target project exists and belongs to the same owner.
      await getProject({ userId, projectId: targetProjectId });
    }

    const { data, error } = await supabase
      .from('conversations')
      .update({ project_id: targetProjectId })
      .eq('id', convId)
      .eq('user_id', userId)
      .select(CONVERSATION_COLUMNS)
      .maybeSingle();

    handleDbError(error, 'Unable to update conversation project assignment.');
    if (!data) {
      throw new ProjectError('Conversation not found.', {
        status: 404,
        code: 'CONVERSATION_NOT_FOUND',
      });
    }
    return data;
  }

  async function getProjectInstructions({ userId, projectId }) {
    const project = await getProject({ userId, projectId });
    return {
      projectId: project.id,
      projectName: project.name,
      instructions: project.instructions ?? '',
      isEnabled: project.instructions_enabled !== false,
      updatedAt: project.updated_at,
    };
  }

  async function setProjectInstructions({ userId, projectId, instructions, isEnabled = true }) {
    if (isEnabled !== undefined && typeof isEnabled !== 'boolean') {
      throw new ProjectError('isEnabled must be a boolean.', {
        status: 400,
        code: 'INVALID_INSTRUCTIONS_ENABLED',
      });
    }
    const updated = await updateProject({
      userId,
      projectId,
      instructions: instructions ?? '',
      instructionsEnabled: isEnabled,
    });
    return {
      projectId: updated.id,
      projectName: updated.name,
      instructions: updated.instructions ?? '',
      isEnabled: updated.instructions_enabled !== false,
      updatedAt: updated.updated_at,
    };
  }

  async function updateProjectInstructions({ userId, projectId, instructions, isEnabled }) {
    if (instructions === undefined && isEnabled === undefined) {
      throw new ProjectError('At least one field (instructions or isEnabled) is required.', {
        status: 400,
        code: 'EMPTY_UPDATE',
      });
    }
    const updated = await updateProject({
      userId,
      projectId,
      instructions,
      instructionsEnabled: isEnabled,
    });
    return {
      projectId: updated.id,
      projectName: updated.name,
      instructions: updated.instructions ?? '',
      isEnabled: updated.instructions_enabled !== false,
      updatedAt: updated.updated_at,
    };
  }

  async function deleteProjectInstructions({ userId, projectId }) {
    const updated = await updateProject({
      userId,
      projectId,
      instructions: '',
      instructionsEnabled: false,
    });
    return {
      projectId: updated.id,
      cleared: true,
      instructions: '',
      isEnabled: false,
    };
  }

  // Strictly scoped helper for AI chat generation: returns instructions ONLY for
  // an active (non-archived) project owned by `userId` with instructions enabled.
  async function getActiveProjectInstructions({ userId, projectId }) {
    if (!projectId) return null;
    const supabase = requireClient();
    if (!isValidUuid(projectId)) return null;

    const { data, error } = await supabase
      .from('projects')
      .select('id, name, instructions, instructions_enabled, archived_at')
      .eq('id', projectId.trim())
      .eq('user_id', userId)
      .maybeSingle();

    handleDbError(error, 'Unable to retrieve project instructions.');
    if (!data || data.archived_at || data.instructions_enabled === false) {
      return null;
    }

    const trimmed = typeof data.instructions === 'string' ? data.instructions.trim() : '';
    if (!trimmed) return null;

    return {
      projectId: data.id,
      projectName: data.name,
      instructions: trimmed,
    };
  }

  return {
    createProject,
    listProjects,
    getProject,
    updateProject,
    archiveProject,
    restoreProject,
    deleteProject,
    listProjectConversations,
    assignConversationToProject,
    getProjectInstructions,
    setProjectInstructions,
    updateProjectInstructions,
    deleteProjectInstructions,
    getActiveProjectInstructions,
  };
}

export const defaultProjectService = createProjectService();
