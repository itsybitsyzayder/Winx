// Centralized client for calling the Winx Express backend.
// Public endpoints (such as /api/health) omit auth headers.
// Protected endpoints attach the current Supabase access token as a Bearer token.
import { supabase } from './supabase.js';

const rawApiBase = (import.meta.env.VITE_API_BASE_URL ?? '').trim();
const API_BASE_URL = (
  rawApiBase || (import.meta.env.DEV ? 'http://localhost:5000/api' : '')
).replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(message, status = 0, { code = null, retryable = false } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}

async function getAccessToken() {
  if (!supabase) {
    throw new ApiError('Supabase authentication is not configured.', 503);
  }
  const { data, error } = await supabase.auth.getSession();
  const accessToken = data?.session?.access_token;
  if (error || !accessToken) {
    throw new ApiError('Your session has expired. Please sign in again.', 401);
  }
  return accessToken;
}

async function parseResponseBody(response) {
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }
  try {
    return await response.text();
  } catch {
    return null;
  }
}

function buildErrorFromResponse(response, payload) {
  const serverMessage =
    typeof payload === 'object' && payload?.error?.message ? payload.error.message : null;
  const code = typeof payload === 'object' && payload?.error?.code ? payload.error.code : null;
  const retryable = Boolean(typeof payload === 'object' && payload?.error?.retryable);

  if (response.status === 401) {
    return new ApiError(
      serverMessage || 'Authentication failed or session expired. Please sign in again.',
      401,
      { code, retryable: false },
    );
  }
  if (response.status === 403) {
    return new ApiError(
      serverMessage || 'Access denied. This account is not authorized for Winx.',
      403,
      { code, retryable: false },
    );
  }
  return new ApiError(
    serverMessage || `Request failed with status ${response.status}.`,
    response.status,
    { code, retryable },
  );
}

export async function apiFetch(path, options = {}) {
  const { requireAuth = true, headers: customHeaders = {}, body, ...rest } = options;
  const headers = new Headers(customHeaders);

  if (requireAuth) {
    const accessToken = await getAccessToken();
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  let preparedBody = body;
  if (
    body !== undefined &&
    body !== null &&
    !(body instanceof FormData) &&
    typeof body === 'object'
  ) {
    if (!headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    preparedBody = JSON.stringify(body);
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  if (!API_BASE_URL) {
    throw new ApiError(
      'Backend API URL is not configured. Set VITE_API_BASE_URL in your deployment environment.',
      503,
      { code: 'API_BASE_URL_MISSING', retryable: false },
    );
  }
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${normalizedPath}`, {
      ...rest,
      headers,
      body: preparedBody,
    });
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw new ApiError('Unable to reach the Winx backend server.', 0, { retryable: true });
  }

  const payload = await parseResponseBody(response);

  if (!response.ok) {
    throw buildErrorFromResponse(response, payload);
  }

  return payload;
}

export function apiGet(path, options = {}) {
  return apiFetch(path, { ...options, method: 'GET' });
}

// Public Phase 0 health endpoint (does not require authentication).
export function getHealth() {
  return apiFetch('/health', { method: 'GET', requireAuth: false });
}

// Protected Phase 2 endpoint verifying JWT and single-owner authorization.
export function getAuthMe() {
  return apiFetch('/auth/me', { method: 'GET', requireAuth: true });
}

// Protected Phase 3 endpoint returning only configured, usable AI models.
export function getAvailableModels() {
  return apiFetch('/ai/models', { method: 'GET', requireAuth: true });
}

// Protected Phase 3 non-streaming chat completion helper.
export function sendChatCompletion({
  model,
  messages,
  generationConfig,
  conversationId = null,
  clientMessageId = null,
  retry = false,
  signal,
}) {
  return apiFetch('/chat/completions', {
    method: 'POST',
    body: {
      model,
      messages,
      generationConfig,
      conversationId,
      clientMessageId,
      retry,
      stream: false,
    },
    signal,
    requireAuth: true,
  });
}

// Protected Phase 4/5 conversation management helpers.
export function createConversationApi({ title, projectId = null, metadata } = {}) {
  return apiFetch('/conversations', {
    method: 'POST',
    body: { title, projectId, metadata },
    requireAuth: true,
  });
}

export function listConversationsApi({ archived = 'false', limit = 30, offset = 0 } = {}) {
  const params = new URLSearchParams({
    archived: String(archived),
    limit: String(limit),
    offset: String(offset),
  });
  return apiFetch(`/conversations?${params.toString()}`, {
    method: 'GET',
    requireAuth: true,
  });
}

export function getConversationApi(conversationId, { limit = 100, offset = 0 } = {}) {
  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  });
  return apiFetch(`/conversations/${encodeURIComponent(conversationId)}?${params.toString()}`, {
    method: 'GET',
    requireAuth: true,
  });
}

export function renameConversationApi(conversationId, title) {
  return apiFetch(`/conversations/${encodeURIComponent(conversationId)}`, {
    method: 'PATCH',
    body: { title },
    requireAuth: true,
  });
}

export function archiveConversationApi(conversationId) {
  return apiFetch(`/conversations/${encodeURIComponent(conversationId)}/archive`, {
    method: 'POST',
    requireAuth: true,
  });
}

export function unarchiveConversationApi(conversationId) {
  return apiFetch(`/conversations/${encodeURIComponent(conversationId)}/unarchive`, {
    method: 'POST',
    requireAuth: true,
  });
}

export function deleteConversationApi(conversationId) {
  return apiFetch(`/conversations/${encodeURIComponent(conversationId)}`, {
    method: 'DELETE',
    requireAuth: true,
  });
}

export function searchConversationsApi(query, { limit = 25, signal } = {}) {
  const params = new URLSearchParams({
    q: query,
    limit: String(limit),
  });
  return apiFetch(`/conversations/search?${params.toString()}`, {
    method: 'GET',
    signal,
    requireAuth: true,
  });
}

export function assignConversationProjectApi(conversationId, projectId) {
  return apiFetch(`/conversations/${encodeURIComponent(conversationId)}/project`, {
    method: 'PATCH',
    body: { projectId: projectId ?? null },
    requireAuth: true,
  });
}

// Protected Phase 5 project management helpers.
export function createProjectApi({ name, description = '', instructions = '', metadata = {} }) {
  return apiFetch('/projects', {
    method: 'POST',
    body: { name, description, instructions, metadata },
    requireAuth: true,
  });
}

export function listProjectsApi({ archived = 'all', limit = 100, offset = 0 } = {}) {
  const params = new URLSearchParams({
    archived: String(archived),
    limit: String(limit),
    offset: String(offset),
  });
  return apiFetch(`/projects?${params.toString()}`, {
    method: 'GET',
    requireAuth: true,
  });
}

export function getProjectApi(projectId) {
  return apiFetch(`/projects/${encodeURIComponent(projectId)}`, {
    method: 'GET',
    requireAuth: true,
  });
}

export function updateProjectApi(projectId, updates) {
  return apiFetch(`/projects/${encodeURIComponent(projectId)}`, {
    method: 'PATCH',
    body: updates,
    requireAuth: true,
  });
}

export function archiveProjectApi(projectId) {
  return apiFetch(`/projects/${encodeURIComponent(projectId)}/archive`, {
    method: 'POST',
    requireAuth: true,
  });
}

export function restoreProjectApi(projectId) {
  return apiFetch(`/projects/${encodeURIComponent(projectId)}/restore`, {
    method: 'POST',
    requireAuth: true,
  });
}

export function deleteProjectApi(projectId) {
  return apiFetch(`/projects/${encodeURIComponent(projectId)}`, {
    method: 'DELETE',
    requireAuth: true,
  });
}

export function listProjectConversationsApi(
  projectId,
  { archived = 'false', limit = 50, offset = 0 } = {},
) {
  const params = new URLSearchParams({
    archived: String(archived),
    limit: String(limit),
    offset: String(offset),
  });
  return apiFetch(`/projects/${encodeURIComponent(projectId)}/conversations?${params.toString()}`, {
    method: 'GET',
    requireAuth: true,
  });
}

// Protected Phase 6 document management helpers.
export function uploadDocumentApi({ file, title = '', description = '', documentType = 'Document', projectId = '' }) {
  const formData = new FormData();
  formData.append('file', file);
  if (title) formData.append('title', title);
  if (description) formData.append('description', description);
  if (documentType) formData.append('documentType', documentType);
  if (projectId) formData.append('projectId', projectId);

  // Do NOT set Content-Type manually; browser sets multipart/form-data with boundary.
  return apiFetch('/documents', {
    method: 'POST',
    body: formData,
    requireAuth: true,
  });
}

export function createDocumentApi({
  title,
  description = '',
  documentType = 'Notes',
  projectId = null,
  content = '',
}) {
  return apiFetch('/documents', {
    method: 'POST',
    body: { title, description, documentType, projectId, content },
    requireAuth: true,
  });
}

export function listDocumentsApi({
  projectId = '',
  documentType = '',
  q = '',
  limit = 100,
  offset = 0,
} = {}) {
  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  });
  if (projectId) params.set('projectId', projectId);
  if (documentType && documentType !== 'All') params.set('documentType', documentType);
  if (q.trim()) params.set('q', q.trim());

  return apiFetch(`/documents?${params.toString()}`, {
    method: 'GET',
    requireAuth: true,
  });
}

export function getDocumentApi(documentId) {
  return apiFetch(`/documents/${encodeURIComponent(documentId)}`, {
    method: 'GET',
    requireAuth: true,
  });
}

export function updateDocumentApi(documentId, updates) {
  return apiFetch(`/documents/${encodeURIComponent(documentId)}`, {
    method: 'PATCH',
    body: updates,
    requireAuth: true,
  });
}

export function deleteDocumentApi(documentId) {
  return apiFetch(`/documents/${encodeURIComponent(documentId)}`, {
    method: 'DELETE',
    requireAuth: true,
  });
}

export function getDocumentDownloadUrlApi(documentId) {
  return apiFetch(`/documents/${encodeURIComponent(documentId)}/download`, {
    method: 'GET',
    requireAuth: true,
  });
}

export function reprocessDocumentApi(documentId) {
  return apiFetch(`/documents/${encodeURIComponent(documentId)}/reprocess`, {
    method: 'POST',
    requireAuth: true,
  });
}

// Protected Phase 6 chapter management helpers.
export function createChapterApi(projectId, { title, chapterNumber, content = '', status = 'draft' }) {
  return apiFetch(`/projects/${encodeURIComponent(projectId)}/chapters`, {
    method: 'POST',
    body: { title, chapterNumber, content, status },
    requireAuth: true,
  });
}

export function listChaptersApi(projectId, { q = '', limit = 200, offset = 0 } = {}) {
  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  });
  if (q.trim()) params.set('q', q.trim());
  return apiFetch(`/projects/${encodeURIComponent(projectId)}/chapters?${params.toString()}`, {
    method: 'GET',
    requireAuth: true,
  });
}

export function getChapterApi(chapterId) {
  return apiFetch(`/chapters/${encodeURIComponent(chapterId)}`, {
    method: 'GET',
    requireAuth: true,
  });
}

export function updateChapterApi(chapterId, updates) {
  return apiFetch(`/chapters/${encodeURIComponent(chapterId)}`, {
    method: 'PATCH',
    body: updates,
    requireAuth: true,
  });
}

export function reorderChaptersApi(projectId, chapterIds) {
  return apiFetch(`/projects/${encodeURIComponent(projectId)}/chapters/reorder`, {
    method: 'POST',
    body: { chapterIds },
    requireAuth: true,
  });
}

export function deleteChapterApi(chapterId) {
  return apiFetch(`/chapters/${encodeURIComponent(chapterId)}`, {
    method: 'DELETE',
    requireAuth: true,
  });
}

// Protected Phase 7 knowledge base & RAG helpers.
export function indexDocumentApi(documentId, { force = false } = {}) {
  return apiFetch(`/knowledge/documents/${encodeURIComponent(documentId)}/index`, {
    method: 'POST',
    body: { force },
    requireAuth: true,
  });
}

export function indexChapterApi(chapterId, { force = false } = {}) {
  return apiFetch(`/knowledge/chapters/${encodeURIComponent(chapterId)}/index`, {
    method: 'POST',
    body: { force },
    requireAuth: true,
  });
}

export function reindexSourceApi(sourceId, sourceType = null) {
  return apiFetch(`/knowledge/sources/${encodeURIComponent(sourceId)}/reindex`, {
    method: 'POST',
    body: sourceType ? { sourceType } : {},
    requireAuth: true,
  });
}

export function getSourceIndexStatusApi(sourceId, sourceType = null) {
  const qs = sourceType ? `?sourceType=${encodeURIComponent(sourceType)}` : '';
  return apiFetch(`/knowledge/sources/${encodeURIComponent(sourceId)}/status${qs}`, {
    method: 'GET',
    requireAuth: true,
  });
}

export function deleteSourceIndexApi(sourceId, sourceType = null) {
  const qs = sourceType ? `?sourceType=${encodeURIComponent(sourceType)}` : '';
  return apiFetch(`/knowledge/sources/${encodeURIComponent(sourceId)}/index${qs}`, {
    method: 'DELETE',
    requireAuth: true,
  });
}

export function getKnowledgeStatsApi(projectId = null) {
  const qs = projectId ? `?projectId=${encodeURIComponent(projectId)}` : '';
  return apiFetch(`/knowledge/stats${qs}`, {
    method: 'GET',
    requireAuth: true,
  });
}

export function searchKnowledgeApi({ query, projectId = null, limit = 6 }) {
  return apiFetch('/knowledge/search', {
    method: 'POST',
    body: { query, projectId, limit },
    requireAuth: true,
  });
}

// Protected Phase 8 persistent memory helpers.
export function listMemoriesApi({
  status = '',
  scopeType = '',
  projectId = '',
  category = '',
  q = '',
  limit = 100,
  offset = 0,
} = {}) {
  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  });
  if (status) params.set('status', status);
  if (scopeType && scopeType !== 'all') params.set('scopeType', scopeType);
  if (projectId) params.set('projectId', projectId);
  if (category && category !== 'all') params.set('category', category);
  if (q.trim()) params.set('q', q.trim());

  return apiFetch(`/memories?${params.toString()}`, {
    method: 'GET',
    requireAuth: true,
  });
}

export function listMemoryCandidatesApi({ projectId = '', limit = 100, offset = 0 } = {}) {
  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  });
  if (projectId) params.set('projectId', projectId);
  return apiFetch(`/memories/candidates?${params.toString()}`, {
    method: 'GET',
    requireAuth: true,
  });
}

export function getMemoryApi(memoryId) {
  return apiFetch(`/memories/${encodeURIComponent(memoryId)}`, {
    method: 'GET',
    requireAuth: true,
  });
}

export function createMemoryApi({
  content,
  scopeType = 'global',
  projectId = null,
  category = 'general_facts',
  memoryType = 'fact',
  importance = 3,
  status = 'approved',
  sourceSummary = 'Manual entry',
}) {
  return apiFetch('/memories', {
    method: 'POST',
    body: {
      content,
      scopeType,
      projectId,
      category,
      memoryType,
      importance,
      status,
      sourceSummary,
    },
    requireAuth: true,
  });
}

export function updateMemoryApi(memoryId, updates) {
  return apiFetch(`/memories/${encodeURIComponent(memoryId)}`, {
    method: 'PATCH',
    body: updates,
    requireAuth: true,
  });
}

export function deleteMemoryApi(memoryId) {
  return apiFetch(`/memories/${encodeURIComponent(memoryId)}`, {
    method: 'DELETE',
    requireAuth: true,
  });
}

export function approveMemoryApi(
  memoryId,
  { content, category, importance, supersedeMemoryId = null } = {},
) {
  return apiFetch(`/memories/${encodeURIComponent(memoryId)}/approve`, {
    method: 'POST',
    body: { content, category, importance, supersedeMemoryId },
    requireAuth: true,
  });
}

export function rejectMemoryApi(memoryId, reason = '') {
  return apiFetch(`/memories/${encodeURIComponent(memoryId)}/reject`, {
    method: 'POST',
    body: { reason },
    requireAuth: true,
  });
}

export function getMemorySourcesApi(memoryId) {
  return apiFetch(`/memories/${encodeURIComponent(memoryId)}/sources`, {
    method: 'GET',
    requireAuth: true,
  });
}

export function getMemoryHistoryApi(memoryId) {
  return apiFetch(`/memories/${encodeURIComponent(memoryId)}/history`, {
    method: 'GET',
    requireAuth: true,
  });
}

export function searchMemoriesApi({
  query,
  scopeType = null,
  projectId = null,
  status = null,
  category = null,
  limit = 50,
}) {
  return apiFetch('/memories/search', {
    method: 'POST',
    body: { query, scopeType, projectId, status, category, limit },
    requireAuth: true,
  });
}

export function extractMemoriesApi({ conversationId, modelId = null, force = false }) {
  return apiFetch('/memories/extract', {
    method: 'POST',
    body: { conversationId, modelId, force },
    requireAuth: true,
  });
}

// Protected Phase 9 personalization & custom instructions helpers.
export function getPersonalizationApi() {
  return apiFetch('/personalization', {
    method: 'GET',
    requireAuth: true,
  });
}

export function updatePersonalizationApi(updates) {
  return apiFetch('/personalization', {
    method: 'PATCH',
    body: updates,
    requireAuth: true,
  });
}

export function getGlobalInstructionsApi() {
  return apiFetch('/instructions', {
    method: 'GET',
    requireAuth: true,
  });
}

export function replaceGlobalInstructionsApi({ instructions = '', isEnabled = true }) {
  return apiFetch('/instructions', {
    method: 'PUT',
    body: { instructions, isEnabled },
    requireAuth: true,
  });
}

export function updateGlobalInstructionsApi({ instructions, isEnabled }) {
  return apiFetch('/instructions', {
    method: 'PATCH',
    body: { instructions, isEnabled },
    requireAuth: true,
  });
}

export function deleteGlobalInstructionsApi() {
  return apiFetch('/instructions', {
    method: 'DELETE',
    requireAuth: true,
  });
}

export function getProjectInstructionsApi(projectId) {
  return apiFetch(`/projects/${encodeURIComponent(projectId)}/instructions`, {
    method: 'GET',
    requireAuth: true,
  });
}

export function replaceProjectInstructionsApi(projectId, { instructions = '', isEnabled = true }) {
  return apiFetch(`/projects/${encodeURIComponent(projectId)}/instructions`, {
    method: 'PUT',
    body: { instructions, isEnabled },
    requireAuth: true,
  });
}

export function updateProjectInstructionsApi(projectId, { instructions, isEnabled }) {
  return apiFetch(`/projects/${encodeURIComponent(projectId)}/instructions`, {
    method: 'PATCH',
    body: { instructions, isEnabled },
    requireAuth: true,
  });
}

export function deleteProjectInstructionsApi(projectId) {
  return apiFetch(`/projects/${encodeURIComponent(projectId)}/instructions`, {
    method: 'DELETE',
    requireAuth: true,
  });
}

// Protected Phase 10 Writing Intelligence & Story Organization helpers.
export function listStoryCharactersApi(projectId, { q = '', role = '' } = {}) {
  const params = new URLSearchParams();
  if (q.trim()) params.set('q', q.trim());
  if (role && role !== 'all') params.set('role', role);
  const qs = params.toString() ? `?${params.toString()}` : '';
  return apiFetch(`/projects/${encodeURIComponent(projectId)}/characters${qs}`, {
    method: 'GET',
    requireAuth: true,
  });
}

export function createStoryCharacterApi(projectId, payload) {
  return apiFetch(`/projects/${encodeURIComponent(projectId)}/characters`, {
    method: 'POST',
    body: payload,
    requireAuth: true,
  });
}

export function updateStoryCharacterApi(characterId, updates) {
  return apiFetch(`/characters/${encodeURIComponent(characterId)}`, {
    method: 'PATCH',
    body: updates,
    requireAuth: true,
  });
}

export function deleteStoryCharacterApi(characterId) {
  return apiFetch(`/characters/${encodeURIComponent(characterId)}`, {
    method: 'DELETE',
    requireAuth: true,
  });
}

export function listStoryRelationshipsApi(projectId) {
  return apiFetch(`/projects/${encodeURIComponent(projectId)}/relationships`, {
    method: 'GET',
    requireAuth: true,
  });
}

export function createStoryRelationshipApi(projectId, payload) {
  return apiFetch(`/projects/${encodeURIComponent(projectId)}/relationships`, {
    method: 'POST',
    body: payload,
    requireAuth: true,
  });
}

export function deleteStoryRelationshipApi(relationshipId) {
  return apiFetch(`/relationships/${encodeURIComponent(relationshipId)}`, {
    method: 'DELETE',
    requireAuth: true,
  });
}

export function listStoryEventsApi(projectId) {
  return apiFetch(`/projects/${encodeURIComponent(projectId)}/events`, {
    method: 'GET',
    requireAuth: true,
  });
}

export function createStoryEventApi(projectId, payload) {
  return apiFetch(`/projects/${encodeURIComponent(projectId)}/events`, {
    method: 'POST',
    body: payload,
    requireAuth: true,
  });
}

export function updateStoryEventApi(eventId, updates) {
  return apiFetch(`/events/${encodeURIComponent(eventId)}`, {
    method: 'PATCH',
    body: updates,
    requireAuth: true,
  });
}

export function deleteStoryEventApi(eventId) {
  return apiFetch(`/events/${encodeURIComponent(eventId)}`, {
    method: 'DELETE',
    requireAuth: true,
  });
}

export function listStoryLocationsApi(projectId) {
  return apiFetch(`/projects/${encodeURIComponent(projectId)}/locations`, {
    method: 'GET',
    requireAuth: true,
  });
}

export function createStoryLocationApi(projectId, payload) {
  return apiFetch(`/projects/${encodeURIComponent(projectId)}/locations`, {
    method: 'POST',
    body: payload,
    requireAuth: true,
  });
}

export function deleteStoryLocationApi(locationId) {
  return apiFetch(`/locations/${encodeURIComponent(locationId)}`, {
    method: 'DELETE',
    requireAuth: true,
  });
}

export function listStoryFactsApi(projectId, { q = '', category = '' } = {}) {
  const params = new URLSearchParams();
  if (q.trim()) params.set('q', q.trim());
  if (category && category !== 'all') params.set('category', category);
  const qs = params.toString() ? `?${params.toString()}` : '';
  return apiFetch(`/projects/${encodeURIComponent(projectId)}/facts${qs}`, {
    method: 'GET',
    requireAuth: true,
  });
}

export function createStoryFactApi(projectId, payload) {
  return apiFetch(`/projects/${encodeURIComponent(projectId)}/facts`, {
    method: 'POST',
    body: payload,
    requireAuth: true,
  });
}

export function deleteStoryFactApi(factId) {
  return apiFetch(`/facts/${encodeURIComponent(factId)}`, {
    method: 'DELETE',
    requireAuth: true,
  });
}

export function listContinuityIssuesApi(projectId) {
  return apiFetch(`/projects/${encodeURIComponent(projectId)}/continuity`, {
    method: 'GET',
    requireAuth: true,
  });
}

export function runContinuityCheckApi(projectId) {
  return apiFetch(`/projects/${encodeURIComponent(projectId)}/continuity/check`, {
    method: 'POST',
    requireAuth: true,
  });
}

export function updateContinuityIssueApi(issueId, updates) {
  return apiFetch(`/continuity/${encodeURIComponent(issueId)}`, {
    method: 'PATCH',
    body: updates,
    requireAuth: true,
  });
}

export function runStoryAnalysisApi(projectId, payload = {}) {
  return apiFetch(`/projects/${encodeURIComponent(projectId)}/story-analysis`, {
    method: 'POST',
    body: payload,
    requireAuth: true,
  });
}

export function listStoryCandidatesApi(projectId, reviewStatus = '') {
  const qs = reviewStatus ? `?reviewStatus=${encodeURIComponent(reviewStatus)}` : '';
  return apiFetch(`/projects/${encodeURIComponent(projectId)}/story-analysis/candidates${qs}`, {
    method: 'GET',
    requireAuth: true,
  });
}

export function approveStoryCandidateApi(candidateId, payload = null) {
  return apiFetch(`/story-analysis/candidates/${encodeURIComponent(candidateId)}/approve`, {
    method: 'POST',
    body: payload ? { payload } : {},
    requireAuth: true,
  });
}

export function rejectStoryCandidateApi(candidateId) {
  return apiFetch(`/story-analysis/candidates/${encodeURIComponent(candidateId)}/reject`, {
    method: 'POST',
    requireAuth: true,
  });
}

// Protected Phase 11 message editing, feedback, writing tools, versions & export helpers.
export function editConversationMessageApi(conversationId, messageId, content) {
  return apiFetch(
    `/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}`,
    {
      method: 'PATCH',
      body: { content },
      requireAuth: true,
    },
  );
}

export function deleteConversationMessageApi(conversationId, messageId) {
  return apiFetch(
    `/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}`,
    {
      method: 'DELETE',
      requireAuth: true,
    },
  );
}

export function setMessageFeedbackApi(conversationId, messageId, { rating, reason = '' }) {
  return apiFetch(
    `/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/feedback`,
    {
      method: 'POST',
      body: { rating, reason },
      requireAuth: true,
    },
  );
}

export function listConversationFeedbackApi(conversationId) {
  return apiFetch(`/conversations/${encodeURIComponent(conversationId)}/feedback`, {
    method: 'GET',
    requireAuth: true,
  });
}

export function runWritingToolApi({
  operation,
  selectedText,
  surroundingContext = '',
  toneNote = '',
  projectId = null,
  modelId = null,
}) {
  return apiFetch('/writing/transform', {
    method: 'POST',
    body: { operation, selectedText, surroundingContext, toneNote, projectId, modelId },
    requireAuth: true,
  });
}

export function listChapterVersionsApi(chapterId) {
  return apiFetch(`/chapters/${encodeURIComponent(chapterId)}/versions`, {
    method: 'GET',
    requireAuth: true,
  });
}

export function createChapterVersionApi(chapterId, versionNote = 'Manual snapshot') {
  return apiFetch(`/chapters/${encodeURIComponent(chapterId)}/versions`, {
    method: 'POST',
    body: { versionNote },
    requireAuth: true,
  });
}

export function restoreChapterVersionApi(chapterId, versionId) {
  return apiFetch(
    `/chapters/${encodeURIComponent(chapterId)}/versions/${encodeURIComponent(versionId)}/restore`,
    {
      method: 'POST',
      requireAuth: true,
    },
  );
}

async function downloadAuthenticatedExport(path, fallbackFilename) {
  const accessToken = await getAccessToken();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const response = await fetch(`${API_BASE_URL}${normalizedPath}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) {
    const payload = await parseResponseBody(response);
    throw buildErrorFromResponse(response, payload);
  }
  const text = await response.text();
  const disposition = response.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const filename = match ? match[1] : fallbackFilename;

  const blob = new Blob([text], { type: response.headers.get('content-type') || 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return filename;
}

export function exportConversationApi(conversationId, format = 'md') {
  return downloadAuthenticatedExport(
    `/conversations/${encodeURIComponent(conversationId)}/export?format=${encodeURIComponent(format)}`,
    `conversation.${format}`,
  );
}

export function exportChapterApi(chapterId, format = 'md') {
  return downloadAuthenticatedExport(
    `/chapters/${encodeURIComponent(chapterId)}/export?format=${encodeURIComponent(format)}`,
    `chapter.${format}`,
  );
}

export function exportDocumentApi(documentId, format = 'md') {
  return downloadAuthenticatedExport(
    `/documents/${encodeURIComponent(documentId)}/export?format=${encodeURIComponent(format)}`,
    `document.${format}`,
  );
}

// Protected Phase 12 full owner workspace JSON backup export (zero secrets).
export function exportWorkspaceBackupApi() {
  return downloadAuthenticatedExport('/export/workspace', 'winx-backup.json');
}

// Protected Phase 3/4 Server-Sent Events (SSE) streaming chat completion helper.
export async function streamChatCompletion({
  model,
  messages,
  generationConfig,
  conversationId = null,
  clientMessageId = null,
  retry = false,
  replaceMessageId = null,
  continueMessageId = null,
  signal,
  onStart,
  onDelta,
  onDone,
  onError,
}) {
  const accessToken = await getAccessToken();

  let response;
  try {
    response = await fetch(`${API_BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify({
        model,
        messages,
        generationConfig,
        conversationId,
        clientMessageId,
        retry,
        replaceMessageId,
        continueMessageId,
        stream: true,
      }),
      signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw new ApiError('Unable to reach the Winx backend server.', 0, { retryable: true });
  }

  if (!response.ok) {
    const payload = await parseResponseBody(response);
    throw buildErrorFromResponse(response, payload);
  }

  if (!response.body) {
    throw new ApiError('Streaming response body is unavailable in this browser.', 0, {
      retryable: true,
    });
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let receivedDone = false;

  const dispatchFrame = (rawFrame) => {
    const lines = rawFrame.split(/\r?\n/);
    let eventName = 'message';
    const dataLines = [];

    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice('event:'.length).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice('data:'.length).trim());
      }
    }

    if (dataLines.length === 0) return;

    let parsed;
    try {
      parsed = JSON.parse(dataLines.join('\n'));
    } catch {
      return;
    }

    if (eventName === 'start' && onStart) {
      onStart(parsed);
    } else if (eventName === 'delta' && onDelta && typeof parsed.text === 'string') {
      onDelta(parsed.text);
    } else if (eventName === 'done') {
      if (!receivedDone) {
        receivedDone = true;
        if (onDone) onDone(parsed);
      }
    } else if (eventName === 'error') {
      const streamErr = new ApiError(
        parsed.message || 'AI generation failed.',
        0,
        { code: parsed.code || 'STREAM_ERROR', retryable: Boolean(parsed.retryable) },
      );
      if (onError) onError(streamErr);
      throw streamErr;
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop() ?? '';

      for (const frame of frames) {
        if (frame.trim()) {
          dispatchFrame(frame);
        }
      }
    }

    if (buffer.trim()) {
      dispatchFrame(buffer);
    }
  } finally {
    reader.releaseLock();
  }
}
