// Persistent conversation and message data-access service (Supabase PostgreSQL).
// Every operation requires a verified `userId` from `req.user.id` (never client-supplied)
// because the backend Supabase client uses the service-role key which bypasses RLS.
import { getSupabase } from '../../config/supabase.js';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const MAX_TITLE_LENGTH = 120;
export const AUTO_TITLE_MAX_LENGTH = 72;
export const DEFAULT_CONVERSATION_LIMIT = 30;
export const MAX_CONVERSATION_LIMIT = 100;
export const DEFAULT_MESSAGE_LIMIT = 100;
export const MAX_MESSAGE_LIMIT = 200;
export const MAX_SEARCH_QUERY_LENGTH = 120;
export const MAX_SEARCH_RESULTS = 25;

export class ConversationError extends Error {
  constructor(message, { status = 500, code = 'CONVERSATION_ERROR' } = {}) {
    super(message);
    this.name = 'ConversationError';
    this.status = status;
    this.code = code;
  }
}

export function isValidUuid(value) {
  return typeof value === 'string' && UUID_PATTERN.test(value.trim());
}

export function generateTitleFromMessage(text) {
  if (typeof text !== 'string') return 'New conversation';
  const collapsed = text.replace(/\s+/g, ' ').trim();
  if (!collapsed) return 'New conversation';
  if (collapsed.length <= AUTO_TITLE_MAX_LENGTH) return collapsed;

  const sliced = collapsed.slice(0, AUTO_TITLE_MAX_LENGTH);
  const lastSpace = sliced.lastIndexOf(' ');
  const base = lastSpace >= 20 ? sliced.slice(0, lastSpace) : sliced;
  return `${base.trim()}…`;
}

export function validateTitle(rawTitle) {
  if (typeof rawTitle !== 'string') {
    throw new ConversationError('Conversation title must be a string.', {
      status: 400,
      code: 'INVALID_TITLE',
    });
  }
  const cleaned = rawTitle.replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    throw new ConversationError('Conversation title cannot be empty.', {
      status: 400,
      code: 'EMPTY_TITLE',
    });
  }
  if (cleaned.length > MAX_TITLE_LENGTH) {
    throw new ConversationError(
      `Conversation title cannot exceed ${MAX_TITLE_LENGTH} characters.`,
      { status: 400, code: 'TITLE_TOO_LONG' },
    );
  }
  return cleaned;
}

function parsePagination(rawLimit, rawOffset, defaultLimit, maxLimit) {
  const limit =
    rawLimit === undefined || rawLimit === ''
      ? defaultLimit
      : Number.parseInt(String(rawLimit), 10);
  const offset =
    rawOffset === undefined || rawOffset === '' ? 0 : Number.parseInt(String(rawOffset), 10);

  if (Number.isNaN(limit) || limit < 1 || limit > maxLimit) {
    throw new ConversationError(`limit must be an integer between 1 and ${maxLimit}.`, {
      status: 400,
      code: 'INVALID_PAGINATION',
    });
  }
  if (Number.isNaN(offset) || offset < 0) {
    throw new ConversationError('offset must be a non-negative integer.', {
      status: 400,
      code: 'INVALID_PAGINATION',
    });
  }
  return { limit, offset };
}

function sanitizeSearchPattern(query) {
  // Escape LIKE wildcards so user input is treated as literal characters.
  return query.replace(/[%_\\]/g, (ch) => `\\${ch}`);
}

function handleDbError(error, fallbackMessage) {
  if (!error) return;
  if (error.code === '42P01') {
    throw new ConversationError(
      'Conversation tables are not initialized yet. Apply supabase/migrations/0001_initial_schema.sql and 0003_security_policies.sql.',
      { status: 503, code: 'SCHEMA_NOT_READY' },
    );
  }
  throw new ConversationError(fallbackMessage, { status: 500, code: 'DATABASE_ERROR' });
}

export function createConversationService({ getClient = () => getSupabase() } = {}) {
  function requireClient() {
    try {
      return getClient();
    } catch {
      throw new ConversationError('Database service is not configured on the server.', {
        status: 503,
        code: 'DATABASE_NOT_CONFIGURED',
      });
    }
  }

  function requireValidConversationId(conversationId) {
    if (!isValidUuid(conversationId)) {
      throw new ConversationError('Invalid conversation identifier.', {
        status: 400,
        code: 'INVALID_CONVERSATION_ID',
      });
    }
    return conversationId.trim();
  }

  async function createConversation({
    userId,
    title,
    titleIsCustom = false,
    projectId = null,
    metadata = {},
  }) {
    const supabase = requireClient();
    const finalTitle =
      title !== undefined && title !== null && String(title).trim().length > 0
        ? validateTitle(title)
        : 'New conversation';

    let validatedProjectId = null;
    if (projectId !== undefined && projectId !== null && projectId !== '') {
      if (!isValidUuid(projectId)) {
        throw new ConversationError('Invalid project identifier.', {
          status: 400,
          code: 'INVALID_PROJECT_ID',
        });
      }
      const { data: ownedProject, error: projError } = await supabase
        .from('projects')
        .select('id')
        .eq('id', projectId.trim())
        .eq('user_id', userId)
        .maybeSingle();
      handleDbError(projError, 'Unable to verify project ownership.');
      if (!ownedProject) {
        throw new ConversationError('Project not found.', {
          status: 404,
          code: 'PROJECT_NOT_FOUND',
        });
      }
      validatedProjectId = ownedProject.id;
    }

    const now = new Date().toISOString();
    const { data, error } = await supabase
      .from('conversations')
      .insert({
        user_id: userId,
        project_id: validatedProjectId,
        title: finalTitle,
        title_is_custom: Boolean(titleIsCustom && title && String(title).trim().length > 0),
        last_message_at: now,
        metadata: metadata && typeof metadata === 'object' ? metadata : {},
      })
      .select(
        'id, user_id, project_id, title, title_is_custom, created_at, updated_at, last_message_at, archived_at, metadata',
      )
      .single();

    handleDbError(error, 'Unable to create conversation.');
    return data;
  }

  async function listConversations({
    userId,
    archived = 'false',
    limit: rawLimit,
    offset: rawOffset,
  }) {
    const supabase = requireClient();
    const { limit, offset } = parsePagination(
      rawLimit,
      rawOffset,
      DEFAULT_CONVERSATION_LIMIT,
      MAX_CONVERSATION_LIMIT,
    );

    let query = supabase
      .from('conversations')
      .select(
        'id, project_id, title, title_is_custom, created_at, updated_at, last_message_at, archived_at, metadata',
        { count: 'exact' },
      )
      .eq('user_id', userId)
      .order('last_message_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (archived === 'true' || archived === true) {
      query = query.not('archived_at', 'is', null);
    } else if (archived !== 'all') {
      query = query.is('archived_at', null);
    }

    const { data, error, count } = await query;
    handleDbError(error, 'Unable to list conversations.');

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

  async function getConversation({ userId, conversationId }) {
    const supabase = requireClient();
    const id = requireValidConversationId(conversationId);

    const { data, error } = await supabase
      .from('conversations')
      .select(
        'id, user_id, project_id, title, title_is_custom, created_at, updated_at, last_message_at, archived_at, metadata',
      )
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle();

    handleDbError(error, 'Unable to retrieve conversation.');
    if (!data) {
      throw new ConversationError('Conversation not found.', {
        status: 404,
        code: 'CONVERSATION_NOT_FOUND',
      });
    }
    return data;
  }

  async function getMessages({
    userId,
    conversationId,
    limit: rawLimit,
    offset: rawOffset,
  }) {
    const supabase = requireClient();
    const id = requireValidConversationId(conversationId);
    const { limit, offset } = parsePagination(
      rawLimit,
      rawOffset,
      DEFAULT_MESSAGE_LIMIT,
      MAX_MESSAGE_LIMIT,
    );

    const { data, error, count } = await supabase
      .from('messages')
      .select(
        'id, conversation_id, role, content, model, status, client_message_id, created_at, updated_at, metadata',
        { count: 'exact' },
      )
      .eq('conversation_id', id)
      .eq('user_id', userId)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(offset, offset + limit - 1);

    handleDbError(error, 'Unable to load conversation messages.');

    return {
      messages: data ?? [],
      pagination: {
        limit,
        offset,
        total: typeof count === 'number' ? count : (data?.length ?? 0),
        hasMore: typeof count === 'number' ? offset + (data?.length ?? 0) < count : false,
      },
    };
  }

  async function getConversationWithMessages({ userId, conversationId, limit, offset }) {
    const conversation = await getConversation({ userId, conversationId });
    const { messages, pagination } = await getMessages({
      userId,
      conversationId: conversation.id,
      limit,
      offset,
    });
    return {
      conversation,
      messages,
      pagination,
    };
  }

  async function renameConversation({ userId, conversationId, title }) {
    const supabase = requireClient();
    const id = requireValidConversationId(conversationId);
    const validatedTitle = validateTitle(title);

    const { data, error } = await supabase
      .from('conversations')
      .update({
        title: validatedTitle,
        title_is_custom: true,
      })
      .eq('id', id)
      .eq('user_id', userId)
      .select(
        'id, project_id, title, title_is_custom, created_at, updated_at, last_message_at, archived_at, metadata',
      )
      .maybeSingle();

    handleDbError(error, 'Unable to rename conversation.');
    if (!data) {
      throw new ConversationError('Conversation not found.', {
        status: 404,
        code: 'CONVERSATION_NOT_FOUND',
      });
    }
    return data;
  }

  async function archiveConversation({ userId, conversationId }) {
    const supabase = requireClient();
    const id = requireValidConversationId(conversationId);

    const { data, error } = await supabase
      .from('conversations')
      .update({ archived_at: new Date().toISOString() })
      .eq('id', id)
      .eq('user_id', userId)
      .select(
        'id, project_id, title, title_is_custom, created_at, updated_at, last_message_at, archived_at, metadata',
      )
      .maybeSingle();

    handleDbError(error, 'Unable to archive conversation.');
    if (!data) {
      throw new ConversationError('Conversation not found.', {
        status: 404,
        code: 'CONVERSATION_NOT_FOUND',
      });
    }
    return data;
  }

  async function unarchiveConversation({ userId, conversationId }) {
    const supabase = requireClient();
    const id = requireValidConversationId(conversationId);

    const { data, error } = await supabase
      .from('conversations')
      .update({ archived_at: null })
      .eq('id', id)
      .eq('user_id', userId)
      .select(
        'id, project_id, title, title_is_custom, created_at, updated_at, last_message_at, archived_at, metadata',
      )
      .maybeSingle();

    handleDbError(error, 'Unable to restore conversation.');
    if (!data) {
      throw new ConversationError('Conversation not found.', {
        status: 404,
        code: 'CONVERSATION_NOT_FOUND',
      });
    }
    return data;
  }

  async function deleteConversation({ userId, conversationId }) {
    const supabase = requireClient();
    const id = requireValidConversationId(conversationId);

    // Deleting the conversation cascades to all associated messages via ON DELETE CASCADE.
    const { data, error } = await supabase
      .from('conversations')
      .delete()
      .eq('id', id)
      .eq('user_id', userId)
      .select('id')
      .maybeSingle();

    handleDbError(error, 'Unable to delete conversation.');
    if (!data) {
      throw new ConversationError('Conversation not found.', {
        status: 404,
        code: 'CONVERSATION_NOT_FOUND',
      });
    }
    return { deleted: true, id: data.id };
  }

  async function saveMessage({
    userId,
    conversationId,
    role,
    content,
    model = null,
    status = 'completed',
    clientMessageId = null,
    metadata = {},
  }) {
    const supabase = requireClient();
    const id = requireValidConversationId(conversationId);

    const normalizedClientId =
      typeof clientMessageId === 'string' && clientMessageId.trim()
        ? clientMessageId.trim().slice(0, 128)
        : null;

    // Idempotency check: if a clientMessageId already exists in this conversation, return it instead of duplicating.
    if (normalizedClientId) {
      const { data: existing, error: lookupError } = await supabase
        .from('messages')
        .select(
          'id, conversation_id, role, content, model, status, client_message_id, created_at, updated_at, metadata',
        )
        .eq('conversation_id', id)
        .eq('user_id', userId)
        .eq('client_message_id', normalizedClientId)
        .maybeSingle();

      handleDbError(lookupError, 'Unable to verify message idempotency.');
      if (existing) {
        return { message: existing, deduplicated: true };
      }
    }

    const { data, error } = await supabase
      .from('messages')
      .insert({
        conversation_id: id,
        user_id: userId,
        role,
        content: typeof content === 'string' ? content : '',
        model: model ?? null,
        status,
        client_message_id: normalizedClientId,
        metadata: metadata && typeof metadata === 'object' ? metadata : {},
      })
      .select(
        'id, conversation_id, role, content, model, status, client_message_id, created_at, updated_at, metadata',
      )
      .single();

    handleDbError(error, 'Unable to save message.');
    return { message: data, deduplicated: false };
  }

  async function updateConversationActivity({ userId, conversationId, autoTitleFrom = null }) {
    const supabase = requireClient();
    const id = requireValidConversationId(conversationId);

    const updates = {
      last_message_at: new Date().toISOString(),
    };

    // Only apply automatic title when the conversation is still using the default title.
    if (autoTitleFrom) {
      const current = await getConversation({ userId, conversationId: id });
      if (!current.title_is_custom && current.title === 'New conversation') {
        updates.title = generateTitleFromMessage(autoTitleFrom);
      }
    }

    const { data, error } = await supabase
      .from('conversations')
      .update(updates)
      .eq('id', id)
      .eq('user_id', userId)
      .select(
        'id, project_id, title, title_is_custom, created_at, updated_at, last_message_at, archived_at, metadata',
      )
      .maybeSingle();

    handleDbError(error, 'Unable to update conversation activity.');
    return data;
  }

  async function searchConversations({ userId, query, limit: rawLimit }) {
    const supabase = requireClient();
    const cleaned = typeof query === 'string' ? query.trim() : '';

    if (!cleaned) {
      return { results: [], query: '' };
    }
    if (cleaned.length > MAX_SEARCH_QUERY_LENGTH) {
      throw new ConversationError(
        `Search query cannot exceed ${MAX_SEARCH_QUERY_LENGTH} characters.`,
        { status: 400, code: 'SEARCH_QUERY_TOO_LONG' },
      );
    }

    const { limit } = parsePagination(rawLimit, 0, MAX_SEARCH_RESULTS, MAX_SEARCH_RESULTS);
    const pattern = `%${sanitizeSearchPattern(cleaned)}%`;

    // 1. Search conversation titles owned by the user.
    const { data: titleMatches, error: titleError } = await supabase
      .from('conversations')
      .select(
        'id, project_id, title, title_is_custom, created_at, updated_at, last_message_at, archived_at, metadata',
      )
      .eq('user_id', userId)
      .ilike('title', pattern)
      .order('last_message_at', { ascending: false })
      .limit(limit);

    handleDbError(titleError, 'Unable to search conversation titles.');

    // 2. Search message content owned by the user (capped to avoid expensive scans).
    const { data: messageMatches, error: msgError } = await supabase
      .from('messages')
      .select('conversation_id, content, created_at')
      .eq('user_id', userId)
      .ilike('content', pattern)
      .order('created_at', { ascending: false })
      .limit(limit * 2);

    handleDbError(msgError, 'Unable to search message history.');

    const byId = new Map();
    for (const conv of titleMatches ?? []) {
      byId.set(conv.id, { ...conv, matchType: 'title', snippet: null });
    }

    const missingIds = [];
    const snippetByConvId = new Map();
    for (const m of messageMatches ?? []) {
      if (!snippetByConvId.has(m.conversation_id)) {
        snippetByConvId.set(m.conversation_id, m.content.slice(0, 140));
      }
      if (!byId.has(m.conversation_id) && !missingIds.includes(m.conversation_id)) {
        missingIds.push(m.conversation_id);
      }
    }

    if (missingIds.length > 0) {
      const { data: extraConvs, error: extraError } = await supabase
        .from('conversations')
        .select(
          'id, title, title_is_custom, created_at, updated_at, last_message_at, archived_at, metadata',
        )
        .eq('user_id', userId)
        .in('id', missingIds.slice(0, limit));

      handleDbError(extraError, 'Unable to load matched conversations.');

      for (const conv of extraConvs ?? []) {
        byId.set(conv.id, {
          ...conv,
          matchType: 'message',
          snippet: snippetByConvId.get(conv.id) ?? null,
        });
      }
    }

    const results = Array.from(byId.values())
      .sort((a, b) => new Date(b.last_message_at).getTime() - new Date(a.last_message_at).getTime())
      .slice(0, limit);

    return { results, query: cleaned };
  }

  // Phase 11: Edit an earlier (or latest) user message and truncate all subsequent
  // messages in THAT conversation only. Never affects other conversations.
  async function editMessageAndTruncate({ userId, conversationId, messageId, content }) {
    const supabase = requireClient();
    const convId = requireValidConversationId(conversationId);
    if (!isValidUuid(messageId)) {
      throw new ConversationError('Invalid message identifier.', {
        status: 400,
        code: 'INVALID_MESSAGE_ID',
      });
    }
    if (typeof content !== 'string' || !content.trim()) {
      throw new ConversationError('Edited message content cannot be empty.', {
        status: 400,
        code: 'EMPTY_MESSAGE_CONTENT',
      });
    }
    const cleanContent = content.trim();

    // Verify conversation ownership
    await getConversation({ userId, conversationId: convId });

    // Load ordered messages in this conversation only
    const { data: ordered, error: loadErr } = await supabase
      .from('messages')
      .select('id, conversation_id, user_id, role, content, model, status, created_at, updated_at, metadata')
      .eq('conversation_id', convId)
      .eq('user_id', userId)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true });

    handleDbError(loadErr, 'Unable to load conversation messages for editing.');

    const list = ordered ?? [];
    const targetIdx = list.findIndex((m) => m.id === messageId.trim());
    if (targetIdx === -1) {
      throw new ConversationError('Message not found in this conversation.', {
        status: 404,
        code: 'MESSAGE_NOT_FOUND',
      });
    }

    const target = list[targetIdx];
    if (target.role !== 'user') {
      throw new ConversationError('Only user messages can be edited.', {
        status: 400,
        code: 'ONLY_USER_MESSAGES_EDITABLE',
      });
    }

    const nowIso = new Date().toISOString();
    const nextMeta = {
      ...(target.metadata && typeof target.metadata === 'object' ? target.metadata : {}),
      editedAt: nowIso,
    };

    // 1. Update the edited message's content
    const { data: updatedMsg, error: updErr } = await supabase
      .from('messages')
      .update({
        content: cleanContent,
        updated_at: nowIso,
        metadata: nextMeta,
      })
      .eq('id', target.id)
      .eq('conversation_id', convId)
      .eq('user_id', userId)
      .select('id, conversation_id, role, content, model, status, created_at, updated_at, metadata')
      .single();

    handleDbError(updErr, 'Unable to update message.');

    // 2. Delete ONLY messages strictly AFTER targetIdx in this same conversation
    const subsequentIds = list.slice(targetIdx + 1).map((m) => m.id);
    if (subsequentIds.length > 0) {
      const { error: delErr } = await supabase
        .from('messages')
        .delete()
        .eq('conversation_id', convId)
        .eq('user_id', userId)
        .in('id', subsequentIds);
      handleDbError(delErr, 'Unable to truncate subsequent messages.');
    }

    await updateConversationActivity({ userId, conversationId: convId });

    const remainingMessages = [...list.slice(0, targetIdx), updatedMsg];
    return {
      message: updatedMsg,
      deletedMessageIds: subsequentIds,
      remainingMessages,
    };
  }

  async function deleteMessage({ userId, conversationId, messageId }) {
    const supabase = requireClient();
    const convId = requireValidConversationId(conversationId);
    if (!isValidUuid(messageId)) {
      throw new ConversationError('Invalid message identifier.', {
        status: 400,
        code: 'INVALID_MESSAGE_ID',
      });
    }
    await getConversation({ userId, conversationId: convId });

    const { data, error } = await supabase
      .from('messages')
      .delete()
      .eq('id', messageId.trim())
      .eq('conversation_id', convId)
      .eq('user_id', userId)
      .select('id')
      .maybeSingle();

    handleDbError(error, 'Unable to delete message.');
    if (!data) {
      throw new ConversationError('Message not found in this conversation.', {
        status: 404,
        code: 'MESSAGE_NOT_FOUND',
      });
    }
    return { deleted: true, id: data.id };
  }

  async function appendToMessage({ userId, conversationId, messageId, appendedText, metadata = null }) {
    const supabase = requireClient();
    const convId = requireValidConversationId(conversationId);
    if (!isValidUuid(messageId)) {
      throw new ConversationError('Invalid message identifier.', {
        status: 400,
        code: 'INVALID_MESSAGE_ID',
      });
    }

    const { data: existing, error: loadErr } = await supabase
      .from('messages')
      .select('id, conversation_id, role, content, model, status, metadata')
      .eq('id', messageId.trim())
      .eq('conversation_id', convId)
      .eq('user_id', userId)
      .maybeSingle();

    handleDbError(loadErr, 'Unable to load message to continue.');
    if (!existing) {
      throw new ConversationError('Message not found.', { status: 404, code: 'MESSAGE_NOT_FOUND' });
    }

    const combined = `${existing.content || ''}${appendedText || ''}`;
    const nextMeta =
      metadata && typeof metadata === 'object'
        ? { ...(existing.metadata || {}), ...metadata }
        : existing.metadata || {};

    const { data: updated, error: updErr } = await supabase
      .from('messages')
      .update({
        content: combined,
        status: 'completed',
        updated_at: new Date().toISOString(),
        metadata: nextMeta,
      })
      .eq('id', existing.id)
      .eq('conversation_id', convId)
      .eq('user_id', userId)
      .select('id, conversation_id, role, content, model, status, created_at, updated_at, metadata')
      .single();

    handleDbError(updErr, 'Unable to append continued response.');
    return updated;
  }

  async function setMessageFeedback({ userId, conversationId, messageId, rating, reason = '' }) {
    const supabase = requireClient();
    const convId = requireValidConversationId(conversationId);
    if (!isValidUuid(messageId)) {
      throw new ConversationError('Invalid message identifier.', {
        status: 400,
        code: 'INVALID_MESSAGE_ID',
      });
    }
    if (!['positive', 'negative'].includes(rating)) {
      throw new ConversationError('Feedback rating must be "positive" or "negative".', {
        status: 400,
        code: 'INVALID_RATING',
      });
    }

    await getConversation({ userId, conversationId: convId });

    // Verify message belongs to this conversation and owner
    const { data: msg, error: msgErr } = await supabase
      .from('messages')
      .select('id, role')
      .eq('id', messageId.trim())
      .eq('conversation_id', convId)
      .eq('user_id', userId)
      .maybeSingle();

    handleDbError(msgErr, 'Unable to verify message for feedback.');
    if (!msg) {
      throw new ConversationError('Message not found in this conversation.', {
        status: 404,
        code: 'MESSAGE_NOT_FOUND',
      });
    }
    if (msg.role !== 'assistant') {
      throw new ConversationError('Feedback can only be recorded for assistant responses.', {
        status: 400,
        code: 'INVALID_FEEDBACK_TARGET',
      });
    }

    const cleanReason = typeof reason === 'string' ? reason.trim().slice(0, 1000) : '';
    const nowIso = new Date().toISOString();

    // Check existing record to prevent duplicate feedback rows per (user_id, message_id)
    const { data: existing, error: exErr } = await supabase
      .from('message_feedback')
      .select('id')
      .eq('user_id', userId)
      .eq('message_id', msg.id)
      .maybeSingle();

    handleDbError(exErr, 'Unable to check existing feedback.');

    if (existing?.id) {
      const { data, error } = await supabase
        .from('message_feedback')
        .update({ rating, reason: cleanReason, updated_at: nowIso })
        .eq('id', existing.id)
        .eq('user_id', userId)
        .select('*')
        .single();
      handleDbError(error, 'Unable to update feedback.');
      return data;
    }

    const { data, error } = await supabase
      .from('message_feedback')
      .insert({
        user_id: userId,
        conversation_id: convId,
        message_id: msg.id,
        rating,
        reason: cleanReason,
      })
      .select('*')
      .single();
    handleDbError(error, 'Unable to save feedback.');
    return data;
  }

  async function listConversationFeedback({ userId, conversationId }) {
    const supabase = requireClient();
    const convId = requireValidConversationId(conversationId);
    await getConversation({ userId, conversationId: convId });

    const { data, error } = await supabase
      .from('message_feedback')
      .select('id, message_id, rating, reason, updated_at')
      .eq('user_id', userId)
      .eq('conversation_id', convId);

    handleDbError(error, 'Unable to load conversation feedback.');
    return data ?? [];
  }

  return {
    createConversation,
    listConversations,
    getConversation,
    getMessages,
    getConversationWithMessages,
    renameConversation,
    archiveConversation,
    unarchiveConversation,
    deleteConversation,
    saveMessage,
    updateConversationActivity,
    searchConversations,
    editMessageAndTruncate,
    deleteMessage,
    appendToMessage,
    setMessageFeedback,
    listConversationFeedback,
  };
}

export const defaultConversationService = createConversationService();
