import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  INITIAL_NOTIFICATIONS,
  INITIAL_SETTINGS,
  formatTimeNow,
} from '../utils/mockData.js';
import { useAuth } from './AuthContext.jsx';
import {
  approveMemoryApi,
  archiveConversationApi,
  archiveProjectApi,
  assignConversationProjectApi,
  createConversationApi,
  createDocumentApi,
  createMemoryApi,
  createProjectApi,
  deleteConversationApi,
  deleteConversationMessageApi,
  deleteDocumentApi,
  deleteGlobalInstructionsApi,
  deleteMemoryApi,
  deleteProjectApi,
  deleteProjectInstructionsApi,
  deleteSourceIndexApi,
  editConversationMessageApi,
  extractMemoriesApi,
  getAvailableModels,
  getConversationApi,
  getDocumentDownloadUrlApi,
  getGlobalInstructionsApi,
  getPersonalizationApi,
  getProjectApi,
  listConversationFeedbackApi,
  listConversationsApi,
  listDocumentsApi,
  listMemoriesApi,
  listProjectsApi,
  reindexSourceApi,
  rejectMemoryApi,
  renameConversationApi,
  replaceGlobalInstructionsApi,
  replaceProjectInstructionsApi,
  reprocessDocumentApi,
  restoreProjectApi,
  searchConversationsApi,
  setMessageFeedbackApi,
  streamChatCompletion,
  unarchiveConversationApi,
  updateDocumentApi,
  updateGlobalInstructionsApi,
  updateMemoryApi,
  updatePersonalizationApi,
  updateProjectApi,
  updateProjectInstructionsApi,
  uploadDocumentApi,
} from '../services/api.js';

const AppContext = createContext(null);

function makeClientMessageId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `cm-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function formatDbTimestamp(iso) {
  if (!iso) return '';
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function formatRelativeDate(iso) {
  if (!iso) return '';
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

function normalizeServerConversation(row, existingMessages = null) {
  return {
    id: row.id,
    title: row.title,
    titleIsCustom: Boolean(row.title_is_custom),
    projectId: row.project_id ?? null,
    createdAt: row.created_at,
    updatedAt: formatDbTimestamp(row.last_message_at || row.updated_at),
    lastMessageAt: row.last_message_at || row.updated_at || row.created_at,
    archived: Boolean(row.archived_at),
    archivedAt: row.archived_at ?? null,
    messages: existingMessages ?? [],
    messagesLoaded: existingMessages !== null,
  };
}

function normalizeServerProject(row) {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? '',
    instructions: row.instructions ?? '',
    instructionsEnabled: row.instructions_enabled !== false,
    category: row.metadata?.category || 'General',
    createdAt: row.created_at,
    updatedAtRaw: row.updated_at || row.created_at,
    updatedAt: formatRelativeDate(row.updated_at || row.created_at),
    archived: Boolean(row.archived_at),
    archivedAt: row.archived_at ?? null,
    metadata: row.metadata ?? {},
  };
}

function normalizeServerMessage(row) {
  const statusMap = {
    completed: 'complete',
    failed: 'error',
    interrupted: 'stopped',
  };
  return {
    id: row.id,
    role: row.role,
    content: row.content ?? '',
    model: row.model ?? null,
    timestamp: formatDbTimestamp(row.created_at),
    status: statusMap[row.status] ?? 'complete',
    sources: Array.isArray(row.metadata?.sources) ? row.metadata.sources : [],
    error: row.status === 'failed' ? 'Previous generation failed. Click Retry to try again.' : null,
  };
}

function buildHistoryForApi(messages) {
  return messages
    .filter(
      (m) =>
        (m.role === 'user' || m.role === 'assistant') &&
        typeof m.content === 'string' &&
        m.content.trim().length > 0 &&
        m.status !== 'error' &&
        m.status !== 'failed' &&
        m.status !== 'stopped' &&
        m.status !== 'interrupted' &&
        m.status !== 'streaming',
    )
    .map((m) => ({
      role: m.role,
      content: m.content.trim(),
    }));
}

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function normalizeServerDocument(row) {
  return {
    id: row.id,
    projectId: row.project_id ?? null,
    title: row.title,
    description: row.description ?? '',
    type: row.document_type || 'Document',
    fileName: row.file_name ?? null,
    extension: row.file_extension ?? null,
    format: (row.file_extension || (row.source_type === 'created' ? '.md' : '')).replace(/^\./, '').toUpperCase() || 'TEXT',
    mimeType: row.mime_type ?? null,
    fileSize: row.file_size ?? 0,
    size: formatBytes(row.file_size),
    sourceType: row.source_type,
    wordCount: row.word_count ?? 0,
    processingStatus: row.processing_status,
    processingError: row.processing_error ?? null,
    indexingStatus: row.indexing_status ?? 'pending',
    indexingError: row.indexing_error ?? null,
    indexedAt: row.indexed_at ?? null,
    hasOriginalFile: Boolean(row.has_original_file),
    extractedText: row.extracted_text ?? undefined,
    updatedAtRaw: row.updated_at || row.created_at,
    updatedAt: formatRelativeDate(row.updated_at || row.created_at),
  };
}

function normalizeServerMemory(row) {
  return {
    id: row.id,
    projectId: row.project_id ?? null,
    scope: row.scope_type || 'global',
    scopeType: row.scope_type || 'global',
    category: row.category || 'general_facts',
    memoryType: row.memory_type || 'fact',
    content: row.content ?? '',
    confidence: row.confidence ?? 1.0,
    evidenceType: row.evidence_type || 'user_stated',
    status: row.status || 'approved',
    importance: row.importance ?? 3,
    sourceSummary: row.source_summary || 'Manual entry',
    supersededBy: row.superseded_by ?? null,
    metadata: row.metadata ?? {},
    createdAtRaw: row.created_at,
    updatedAtRaw: row.updated_at || row.created_at,
    updatedAt: formatRelativeDate(row.updated_at || row.created_at),
    approvedAt: row.approved_at ? formatRelativeDate(row.approved_at) : null,
    rejectedAt: row.rejected_at ? formatRelativeDate(row.rejected_at) : null,
  };
}

const EMPTY_PERSONALIZATION = {
  preferredLanguage: '',
  responseLength: '',
  communicationStyle: '',
  responseTone: '',
  formattingPreference: '',
  explanationDetail: '',
  technicalLanguagePreference: '',
  updatedAt: null,
};

const EMPTY_GLOBAL_INSTRUCTIONS = {
  instructions: '',
  isEnabled: true,
  updatedAt: null,
};

function normalizeServerPersonalization(row) {
  if (!row) return { ...EMPTY_PERSONALIZATION };
  return {
    preferredLanguage: row.preferred_language ?? '',
    responseLength: row.response_length ?? '',
    communicationStyle: row.communication_style ?? '',
    responseTone: row.response_tone ?? '',
    formattingPreference: row.formatting_preference ?? '',
    explanationDetail: row.explanation_detail ?? '',
    technicalLanguagePreference: row.technical_language_preference ?? '',
    updatedAt: row.updated_at ? formatRelativeDate(row.updated_at) : null,
  };
}

function normalizeServerGlobalInstructions(row) {
  if (!row) return { ...EMPTY_GLOBAL_INSTRUCTIONS };
  return {
    instructions: row.instructions ?? '',
    isEnabled: row.is_enabled !== false,
    updatedAt: row.updated_at ? formatRelativeDate(row.updated_at) : null,
  };
}

function sortByRecent(list) {
  return [...list].sort(
    (a, b) => new Date(b.lastMessageAt || 0).getTime() - new Date(a.lastMessageAt || 0).getTime(),
  );
}

function sortProjectsByUpdated(list) {
  return [...list].sort(
    (a, b) => new Date(b.updatedAtRaw || 0).getTime() - new Date(a.updatedAtRaw || 0).getTime(),
  );
}

export function AppProvider({ children }) {
  const { user, session } = useAuth();

  // Persistent conversations (Phase 4)
  const [conversations, setConversations] = useState([]);
  const [conversationsLoading, setConversationsLoading] = useState(false);
  const [conversationsError, setConversationsError] = useState('');
  const [loadingConversationId, setLoadingConversationId] = useState(null);
  const [conversationLoadError, setConversationLoadError] = useState('');

  // Persistent projects (Phase 5)
  const [projects, setProjects] = useState([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [projectsError, setProjectsError] = useState('');
  const [loadingProjectId, setLoadingProjectId] = useState(null);

  // Persistent documents (Phase 6)
  const [documents, setDocuments] = useState([]);
  const [documentsLoading, setDocumentsLoading] = useState(false);
  const [documentsError, setDocumentsError] = useState('');

  // Persistent memories (Phase 8)
  const [memories, setMemories] = useState([]);
  const [memoriesLoading, setMemoriesLoading] = useState(false);
  const [memoriesError, setMemoriesError] = useState('');

  // Persistent personalization & global instructions (Phase 9)
  const [personalization, setPersonalization] = useState({ ...EMPTY_PERSONALIZATION });
  const [globalInstructions, setGlobalInstructions] = useState({ ...EMPTY_GLOBAL_INSTRUCTIONS });
  const [personalizationLoading, setPersonalizationLoading] = useState(false);
  const [personalizationError, setPersonalizationError] = useState('');

  // Local UI preferences
  const [notifications, setNotifications] = useState(INITIAL_NOTIFICATIONS);
  const [settings, setSettings] = useState({
    ...INITIAL_SETTINGS,
    selectedModel: '',
  });

  // Live backend model registry state (Phase 3)
  const [models, setModels] = useState([]);
  const [providerStatus, setProviderStatus] = useState(null);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsError, setModelsError] = useState('');

  const [generatingConvId, setGeneratingConvId] = useState(null);
  const [toasts, setToasts] = useState([]);

  const timersRef = useRef([]);
  const activeAbortRef = useRef(null);
  const conversationsRef = useRef(conversations);
  const loadRequestSeqRef = useRef(0);
  const projectLoadSeqRef = useRef(0);

  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);

  const showToast = useCallback((message, variant = 'info') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, message, variant }]);
    const timer = window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
    timersRef.current.push(timer);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshModels = useCallback(async () => {
    if (!session || !user) {
      setModels([]);
      setProviderStatus(null);
      setModelsError('');
      return;
    }

    setModelsLoading(true);
    setModelsError('');
    try {
      const data = await getAvailableModels();
      const nextModels = Array.isArray(data?.models) ? data.models : [];
      setModels(nextModels);
      setProviderStatus(data?.providers ?? null);

      setSettings((prev) => {
        const stillValid = nextModels.some((m) => m.id === prev.selectedModel);
        if (stillValid) return prev;
        return { ...prev, selectedModel: nextModels[0]?.id ?? '' };
      });
    } catch (err) {
      setModels([]);
      setModelsError(err?.message || 'Unable to load available AI models.');
    } finally {
      setModelsLoading(false);
    }
  }, [session, user]);

  const refreshConversations = useCallback(async () => {
    if (!session || !user) {
      setConversations([]);
      setConversationsError('');
      return;
    }

    setConversationsLoading(true);
    setConversationsError('');
    try {
      const data = await listConversationsApi({ archived: 'all', limit: 60, offset: 0 });
      const rows = Array.isArray(data?.conversations) ? data.conversations : [];

      setConversations((prev) => {
        const prevById = new Map(prev.map((c) => [c.id, c]));
        const merged = rows.map((row) => {
          const existing = prevById.get(row.id);
          return normalizeServerConversation(
            row,
            existing?.messagesLoaded ? existing.messages : null,
          );
        });
        return sortByRecent(merged);
      });
    } catch (err) {
      setConversationsError(err?.message || 'Unable to load conversation history.');
    } finally {
      setConversationsLoading(false);
    }
  }, [session, user]);

  const refreshProjects = useCallback(async () => {
    if (!session || !user) {
      setProjects([]);
      setProjectsError('');
      return;
    }

    setProjectsLoading(true);
    setProjectsError('');
    try {
      const data = await listProjectsApi({ archived: 'all', limit: 100, offset: 0 });
      const rows = Array.isArray(data?.projects) ? data.projects : [];
      setProjects(sortProjectsByUpdated(rows.map(normalizeServerProject)));
    } catch (err) {
      setProjectsError(err?.message || 'Unable to load projects.');
    } finally {
      setProjectsLoading(false);
    }
  }, [session, user]);

  const refreshDocuments = useCallback(async () => {
    if (!session || !user) {
      setDocuments([]);
      setDocumentsError('');
      return;
    }

    setDocumentsLoading(true);
    setDocumentsError('');
    try {
      const data = await listDocumentsApi({ limit: 100, offset: 0 });
      const rows = Array.isArray(data?.documents) ? data.documents : [];
      setDocuments(rows.map(normalizeServerDocument));
    } catch (err) {
      setDocumentsError(err?.message || 'Unable to load documents.');
    } finally {
      setDocumentsLoading(false);
    }
  }, [session, user]);

  const refreshMemories = useCallback(async () => {
    if (!session || !user) {
      setMemories([]);
      setMemoriesError('');
      return;
    }

    setMemoriesLoading(true);
    setMemoriesError('');
    try {
      const data = await listMemoriesApi({ limit: 200, offset: 0 });
      const rows = Array.isArray(data?.memories) ? data.memories : [];
      setMemories(rows.map(normalizeServerMemory));
    } catch (err) {
      setMemoriesError(err?.message || 'Unable to load persistent memories.');
    } finally {
      setMemoriesLoading(false);
    }
  }, [session, user]);

  const refreshPersonalization = useCallback(async () => {
    if (!session || !user) {
      setPersonalization({ ...EMPTY_PERSONALIZATION });
      setGlobalInstructions({ ...EMPTY_GLOBAL_INSTRUCTIONS });
      setPersonalizationError('');
      return;
    }

    setPersonalizationLoading(true);
    setPersonalizationError('');
    try {
      const [persRes, instRes] = await Promise.all([
        getPersonalizationApi(),
        getGlobalInstructionsApi(),
      ]);
      setPersonalization(normalizeServerPersonalization(persRes?.settings));
      setGlobalInstructions(normalizeServerGlobalInstructions(instRes?.instructions));
    } catch (err) {
      setPersonalizationError(err?.message || 'Unable to load personalization settings.');
    } finally {
      setPersonalizationLoading(false);
    }
  }, [session, user]);

  useEffect(() => {
    refreshModels();
    refreshConversations();
    refreshProjects();
    refreshDocuments();
    refreshMemories();
    refreshPersonalization();
  }, [
    refreshModels,
    refreshConversations,
    refreshProjects,
    refreshDocuments,
    refreshMemories,
    refreshPersonalization,
  ]);

  const loadConversation = useCallback(
    async (conversationId, { force = false } = {}) => {
      if (!session || !user || !conversationId) return null;

      const existing = conversationsRef.current.find((c) => c.id === conversationId);
      if (!force && existing?.messagesLoaded) {
        setConversationLoadError('');
        return existing;
      }

      const requestSeq = ++loadRequestSeqRef.current;
      setLoadingConversationId(conversationId);
      setConversationLoadError('');

      try {
        const [data, feedbackRes] = await Promise.all([
          getConversationApi(conversationId, { limit: 100, offset: 0 }),
          listConversationFeedbackApi(conversationId).catch(() => ({ feedback: [] })),
        ]);
        if (requestSeq !== loadRequestSeqRef.current) return null;

        const feedbackByMsgId = new Map(
          (feedbackRes?.feedback ?? []).map((f) => [f.message_id, { rating: f.rating, reason: f.reason }]),
        );

        const loadedMessages = (data.messages ?? []).map((row) => ({
          ...normalizeServerMessage(row),
          feedback: feedbackByMsgId.get(row.id) ?? null,
        }));
        const normalized = normalizeServerConversation(data.conversation, loadedMessages);

        setConversations((prev) => {
          const exists = prev.some((c) => c.id === normalized.id);
          const next = exists
            ? prev.map((c) => (c.id === normalized.id ? normalized : c))
            : [normalized, ...prev];
          return sortByRecent(next);
        });

        return normalized;
      } catch (err) {
        if (requestSeq === loadRequestSeqRef.current) {
          setConversationLoadError(err?.message || 'Unable to load this conversation.');
        }
        return null;
      } finally {
        if (requestSeq === loadRequestSeqRef.current) {
          setLoadingConversationId((curr) => (curr === conversationId ? null : curr));
        }
      }
    },
    [session, user],
  );

  const loadProject = useCallback(
    async (projectId) => {
      if (!session || !user || !projectId) return null;

      const seq = ++projectLoadSeqRef.current;
      setLoadingProjectId(projectId);
      try {
        const data = await getProjectApi(projectId);
        if (seq !== projectLoadSeqRef.current) return null;

        const normalized = normalizeServerProject(data.project);
        setProjects((prev) => {
          const exists = prev.some((p) => p.id === normalized.id);
          const next = exists
            ? prev.map((p) => (p.id === normalized.id ? normalized : p))
            : [normalized, ...prev];
          return sortProjectsByUpdated(next);
        });
        return normalized;
      } catch {
        return null;
      } finally {
        if (seq === projectLoadSeqRef.current) {
          setLoadingProjectId((curr) => (curr === projectId ? null : curr));
        }
      }
    },
    [session, user],
  );

  const getSelectedModelObj = useCallback(() => {
    if (models.length === 0) return null;
    return models.find((m) => m.id === settings.selectedModel) || models[0];
  }, [models, settings.selectedModel]);

  const stopGeneration = useCallback(() => {
    if (activeAbortRef.current) {
      activeAbortRef.current.abort();
      activeAbortRef.current = null;
    }
  }, []);

  const runStreamingReply = useCallback(
    async ({
      conversationId,
      historyMessages,
      assistantMessageId,
      clientMessageId = null,
      retry = false,
      replaceMessageId = null,
      continueMessageId = null,
    }) => {
      const activeModel = getSelectedModelObj();
      if (!activeModel) {
        const msg =
          modelsError ||
          'No AI provider is configured yet. Set OPENAI_API_KEY or GEMINI_API_KEY in backend/.env.';
        setConversations((prev) =>
          prev.map((conv) =>
            conv.id === conversationId
              ? {
                  ...conv,
                  messages: conv.messages.map((m) =>
                    m.id === assistantMessageId
                      ? { ...m, status: 'error', error: msg, retryable: false }
                      : m,
                  ),
                }
              : conv,
          ),
        );
        return;
      }

      if (activeAbortRef.current) {
        activeAbortRef.current.abort();
      }
      const controller = new AbortController();
      activeAbortRef.current = controller;
      setGeneratingConvId(conversationId);

      try {
        await streamChatCompletion({
          model: activeModel.id,
          messages: historyMessages,
          conversationId,
          clientMessageId,
          retry,
          replaceMessageId,
          continueMessageId,
          signal: controller.signal,
          onStart(meta) {
            const nowIso = new Date().toISOString();
            const incomingSources = Array.isArray(meta?.sources) ? meta.sources : [];
            setConversations((prev) =>
              sortByRecent(
                prev.map((conv) =>
                  conv.id === conversationId
                    ? {
                        ...conv,
                        title: meta?.conversationTitle || conv.title,
                        lastMessageAt: nowIso,
                        updatedAt: formatTimeNow(),
                        messages:
                          incomingSources.length > 0
                            ? conv.messages.map((m) =>
                                m.id === assistantMessageId
                                  ? { ...m, sources: incomingSources }
                                  : m,
                              )
                            : conv.messages,
                      }
                    : conv,
                ),
              ),
            );
          },
          onDelta(deltaText) {
            setConversations((prev) =>
              prev.map((conv) =>
                conv.id === conversationId
                  ? {
                      ...conv,
                      messages: conv.messages.map((m) =>
                        m.id === assistantMessageId
                          ? { ...m, content: `${m.content}${deltaText}` }
                          : m,
                      ),
                    }
                  : conv,
              ),
            );
          },
          onDone(meta) {
            const now = formatTimeNow();
            const nowIso = new Date().toISOString();
            setConversations((prev) =>
              sortByRecent(
                prev.map((conv) =>
                  conv.id === conversationId
                    ? {
                        ...conv,
                        title: meta?.conversationTitle || conv.title,
                        updatedAt: now,
                        lastMessageAt: nowIso,
                        messages: conv.messages.map((m) =>
                          m.id === assistantMessageId
                            ? {
                                ...m,
                                id: meta?.assistantMessageId || m.id,
                                model: meta?.displayName || activeModel.displayName,
                                timestamp: now,
                                status: 'complete',
                                sources: Array.isArray(meta?.sources)
                                  ? meta.sources
                                  : m.sources ?? [],
                                error: null,
                              }
                            : m,
                        ),
                      }
                    : conv,
                ),
              ),
            );
          },
        });

        setConversations((prev) =>
          prev.map((conv) =>
            conv.id === conversationId
              ? {
                  ...conv,
                  messages: conv.messages.map((m) =>
                    m.id === assistantMessageId && m.status === 'streaming'
                      ? { ...m, status: 'complete', timestamp: formatTimeNow() }
                      : m,
                  ),
                }
              : conv,
          ),
        );
      } catch (err) {
        if (err?.name === 'AbortError' || controller.signal.aborted) {
          setConversations((prev) =>
            prev.map((conv) =>
              conv.id === conversationId
                ? {
                    ...conv,
                    messages: conv.messages.map((m) =>
                      m.id === assistantMessageId
                        ? { ...m, status: 'stopped', timestamp: formatTimeNow() }
                        : m,
                    ),
                  }
                : conv,
            ),
          );
        } else {
          const message = err?.message || 'Unable to generate a response. Please try again.';
          setConversations((prev) =>
            prev.map((conv) =>
              conv.id === conversationId
                ? {
                    ...conv,
                    messages: conv.messages.map((m) =>
                      m.id === assistantMessageId
                        ? {
                            ...m,
                            status: 'error',
                            error: message,
                            retryable: err?.retryable !== false,
                            timestamp: formatTimeNow(),
                          }
                        : m,
                    ),
                  }
                : conv,
            ),
          );
        }
      } finally {
        if (activeAbortRef.current === controller) {
          activeAbortRef.current = null;
        }
        setGeneratingConvId((current) => (current === conversationId ? null : current));
      }
    },
    [getSelectedModelObj, modelsError],
  );

  const createConversation = useCallback(
    async (initialText, options = {}) => {
      const trimmed = (initialText ?? '').trim();
      const activeModel = getSelectedModelObj();

      const attachmentsSuffix =
        options.attachments && options.attachments.length > 0
          ? `\n\n[Attached locally: ${options.attachments.map((a) => a.name).join(', ')}]`
          : '';
      const userContent = `${trimmed}${attachmentsSuffix}`.trim();

      let serverConv;
      try {
        const res = await createConversationApi({
          title: options.title || undefined,
          projectId: options.projectId || null,
        });
        serverConv = res.conversation;
      } catch (err) {
        showToast(err?.message || 'Unable to create conversation.', 'warning');
        return null;
      }

      const now = formatTimeNow();
      const clientMessageId = makeClientMessageId();
      const userMessage = userContent
        ? {
            id: `temp-u-${clientMessageId}`,
            role: 'user',
            content: userContent,
            timestamp: now,
            status: 'complete',
          }
        : null;

      const assistantId = `temp-a-${Date.now()}`;
      const assistantPlaceholder = userContent
        ? {
            id: assistantId,
            role: 'assistant',
            model: activeModel?.displayName ?? 'Winx',
            content: '',
            timestamp: now,
            status: 'streaming',
            error: null,
          }
        : null;

      const initialMessages = userContent ? [userMessage, assistantPlaceholder] : [];
      const normalized = normalizeServerConversation(serverConv, initialMessages);

      setConversations((prev) => sortByRecent([normalized, ...prev]));

      if (userContent) {
        runStreamingReply({
          conversationId: normalized.id,
          historyMessages: [{ role: 'user', content: userContent }],
          assistantMessageId: assistantId,
          clientMessageId,
          retry: false,
        });
      }

      return normalized.id;
    },
    [getSelectedModelObj, runStreamingReply, showToast],
  );

  const sendMessage = useCallback(
    (conversationId, text, attachments = []) => {
      if (generatingConvId) return;
      const trimmed = text.trim();
      if (!trimmed && attachments.length === 0) return;

      const conv = conversationsRef.current.find((c) => c.id === conversationId);
      if (!conv) return;

      const now = formatTimeNow();
      const activeModel = getSelectedModelObj();
      const attachmentsSuffix =
        attachments.length > 0
          ? `\n\n[Attached locally: ${attachments.map((a) => a.name).join(', ')}]`
          : '';

      const userContent = `${trimmed || 'Shared attachment(s)'}${attachmentsSuffix}`.trim();
      const clientMessageId = makeClientMessageId();

      const userMessage = {
        id: `temp-u-${clientMessageId}`,
        role: 'user',
        content: userContent,
        timestamp: now,
        status: 'complete',
      };

      const assistantId = `temp-a-${Date.now()}`;
      const assistantPlaceholder = {
        id: assistantId,
        role: 'assistant',
        model: activeModel?.displayName ?? 'Winx',
        content: '',
        timestamp: now,
        status: 'streaming',
        error: null,
      };

      const historyForApi = [
        ...buildHistoryForApi(conv.messages),
        { role: 'user', content: userContent },
      ];

      setConversations((prev) =>
        sortByRecent(
          prev.map((c) =>
            c.id === conversationId
              ? {
                  ...c,
                  updatedAt: now,
                  lastMessageAt: new Date().toISOString(),
                  messages: [...c.messages, userMessage, assistantPlaceholder],
                }
              : c,
          ),
        ),
      );

      runStreamingReply({
        conversationId,
        historyMessages: historyForApi,
        assistantMessageId: assistantId,
        clientMessageId,
        retry: false,
      });
    },
    [generatingConvId, getSelectedModelObj, runStreamingReply],
  );

  const regenerateMessage = useCallback(
    (conversationId, assistantMessageId) => {
      if (generatingConvId) return;
      const conv = conversationsRef.current.find((c) => c.id === conversationId);
      if (!conv) return;

      const idx = conv.messages.findIndex((m) => m.id === assistantMessageId);
      if (idx === -1) return;

      const precedingMessages = conv.messages.slice(0, idx);
      const historyForApi = buildHistoryForApi(precedingMessages);
      if (historyForApi.length === 0 || historyForApi[historyForApi.length - 1].role !== 'user') {
        showToast('Cannot retry without a preceding user message.', 'warning');
        return;
      }

      const activeModel = getSelectedModelObj();
      setConversations((prev) =>
        prev.map((c) =>
          c.id === conversationId
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === assistantMessageId
                    ? {
                        ...m,
                        model: activeModel?.displayName ?? m.model,
                        content: '',
                        status: 'streaming',
                        error: null,
                      }
                    : m,
                ),
              }
            : c,
        ),
      );

      runStreamingReply({
        conversationId,
        historyMessages: historyForApi,
        assistantMessageId,
        retry: true,
        replaceMessageId: assistantMessageId,
      });
    },
    [generatingConvId, getSelectedModelObj, runStreamingReply, showToast],
  );

  // Phase 11: ChatGPT-style edit of an earlier (or latest) user message:
  // updates message in DB, removes all subsequent messages, and restarts AI generation
  // using ONLY the edited conversation history.
  const editUserMessage = useCallback(
    async (conversationId, messageId, newContent) => {
      if (generatingConvId) return false;
      const trimmed = (newContent ?? '').trim();
      if (!trimmed) return false;

      const conv = conversationsRef.current.find((c) => c.id === conversationId);
      if (!conv) return false;

      const targetIdx = conv.messages.findIndex((m) => m.id === messageId);
      if (targetIdx === -1) return false;

      try {
        const res = await editConversationMessageApi(conversationId, messageId, trimmed);
        const activeModel = getSelectedModelObj();
        const now = formatTimeNow();
        const assistantPlaceholderId = `msg-a-${Date.now()}`;
        const assistantPlaceholder = {
          id: assistantPlaceholderId,
          role: 'assistant',
          model: activeModel?.displayName ?? null,
          content: '',
          timestamp: now,
          status: 'streaming',
          error: null,
        };

        const editedUserMsg = {
          ...conv.messages[targetIdx],
          content: res.message?.content ?? trimmed,
          timestamp: now,
        };
        const truncatedHistory = [...conv.messages.slice(0, targetIdx), editedUserMsg];
        const historyForApi = buildHistoryForApi(truncatedHistory);

        setConversations((prev) =>
          sortByRecent(
            prev.map((c) =>
              c.id === conversationId
                ? {
                    ...c,
                    updatedAt: now,
                    lastMessageAt: new Date().toISOString(),
                    messages: [...truncatedHistory, assistantPlaceholder],
                  }
                : c,
            ),
          ),
        );

        runStreamingReply({
          conversationId,
          historyMessages: historyForApi,
          assistantMessageId: assistantPlaceholderId,
          retry: true,
        });
        return true;
      } catch (err) {
        showToast(err?.message || 'Unable to edit message.', 'warning');
        return false;
      }
    },
    [generatingConvId, getSelectedModelObj, runStreamingReply, showToast],
  );

  // Phase 11: Continue generating from the end of an existing AI response without restarting.
  const continueAssistantMessage = useCallback(
    (conversationId, assistantMessageId) => {
      if (generatingConvId) return;
      const conv = conversationsRef.current.find((c) => c.id === conversationId);
      if (!conv) return;

      const idx = conv.messages.findIndex((m) => m.id === assistantMessageId);
      if (idx === -1) return;

      const messagesUpToTarget = conv.messages.slice(0, idx + 1);
      const historyForApi = [
        ...buildHistoryForApi(messagesUpToTarget),
        {
          role: 'user',
          content:
            'Continue directly from where your previous response ended. Do not repeat or summarize what you already wrote.',
        },
      ];

      setConversations((prev) =>
        prev.map((c) =>
          c.id === conversationId
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === assistantMessageId ? { ...m, status: 'streaming', error: null } : m,
                ),
              }
            : c,
        ),
      );

      runStreamingReply({
        conversationId,
        historyMessages: historyForApi,
        assistantMessageId,
        retry: true,
        continueMessageId: assistantMessageId,
      });
    },
    [generatingConvId, runStreamingReply],
  );

  const deleteChatMessage = useCallback(
    async (conversationId, messageId) => {
      if (generatingConvId) return false;
      try {
        await deleteConversationMessageApi(conversationId, messageId);
        setConversations((prev) =>
          prev.map((c) =>
            c.id === conversationId
              ? { ...c, messages: c.messages.filter((m) => m.id !== messageId) }
              : c,
          ),
        );
        showToast('Message deleted.');
        return true;
      } catch (err) {
        showToast(err?.message || 'Unable to delete message.', 'warning');
        return false;
      }
    },
    [generatingConvId, showToast],
  );

  const submitMessageFeedback = useCallback(
    async (conversationId, messageId, rating, reason = '') => {
      try {
        const res = await setMessageFeedbackApi(conversationId, messageId, { rating, reason });
        setConversations((prev) =>
          prev.map((c) =>
            c.id === conversationId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === messageId
                      ? { ...m, feedback: { rating: res.feedback.rating, reason: res.feedback.reason } }
                      : m,
                  ),
                }
              : c,
          ),
        );
        showToast('Feedback saved.', 'success');
        return true;
      } catch (err) {
        showToast(err?.message || 'Unable to save feedback.', 'warning');
        return false;
      }
    },
    [showToast],
  );

  const renameConversation = useCallback(
    async (id, newTitle) => {
      const trimmed = newTitle.trim();
      if (!trimmed) return false;
      try {
        const { conversation } = await renameConversationApi(id, trimmed);
        setConversations((prev) =>
          prev.map((conv) =>
            conv.id === id
              ? { ...conv, title: conversation.title, titleIsCustom: true }
              : conv,
          ),
        );
        showToast('Conversation renamed.', 'success');
        return true;
      } catch (err) {
        showToast(err?.message || 'Unable to rename conversation.', 'warning');
        return false;
      }
    },
    [showToast],
  );

  const toggleArchiveConversation = useCallback(
    async (id) => {
      const target = conversationsRef.current.find((c) => c.id === id);
      if (!target) return false;
      try {
        const res = target.archived
          ? await unarchiveConversationApi(id)
          : await archiveConversationApi(id);
        const updated = res.conversation;
        setConversations((prev) =>
          prev.map((conv) =>
            conv.id === id
              ? {
                  ...conv,
                  archived: Boolean(updated.archived_at),
                  archivedAt: updated.archived_at ?? null,
                }
              : conv,
          ),
        );
        showToast(updated.archived_at ? 'Conversation archived.' : 'Conversation restored.');
        return true;
      } catch (err) {
        showToast(err?.message || 'Unable to update archive status.', 'warning');
        return false;
      }
    },
    [showToast],
  );

  const deleteConversation = useCallback(
    async (id) => {
      if (generatingConvId === id) {
        stopGeneration();
      }
      try {
        await deleteConversationApi(id);
        setConversations((prev) => prev.filter((conv) => conv.id !== id));
        showToast('Conversation deleted.');
        return true;
      } catch (err) {
        showToast(err?.message || 'Unable to delete conversation.', 'warning');
        return false;
      }
    },
    [generatingConvId, showToast, stopGeneration],
  );

  const assignConversationToProject = useCallback(
    async (conversationId, projectId) => {
      try {
        const { conversation } = await assignConversationProjectApi(conversationId, projectId);
        setConversations((prev) =>
          prev.map((conv) =>
            conv.id === conversationId
              ? { ...conv, projectId: conversation.project_id ?? null }
              : conv,
          ),
        );
        showToast(
          conversation.project_id
            ? 'Conversation moved to project.'
            : 'Conversation removed from project.',
          'success',
        );
        return true;
      } catch (err) {
        showToast(err?.message || 'Unable to update conversation project.', 'warning');
        return false;
      }
    },
    [showToast],
  );

  const searchConversations = useCallback(async (query, { signal } = {}) => {
    const res = await searchConversationsApi(query, { limit: 25, signal });
    return (res.results ?? []).map((row) => ({
      ...normalizeServerConversation(row, null),
      matchType: row.matchType,
      snippet: row.snippet,
    }));
  }, []);

  // Persistent Phase 5 project mutations
  const createProject = useCallback(
    async (data) => {
      try {
        const { project } = await createProjectApi({
          name: data.name,
          description: data.description ?? '',
          instructions: data.instructions ?? '',
          metadata: { category: data.category || 'General' },
        });
        const normalized = normalizeServerProject(project);
        setProjects((prev) => sortProjectsByUpdated([normalized, ...prev]));
        showToast(`Project "${normalized.name}" created.`, 'success');
        return normalized;
      } catch (err) {
        showToast(err?.message || 'Unable to create project.', 'warning');
        return null;
      }
    },
    [showToast],
  );

  const updateProject = useCallback(
    async (id, updates) => {
      try {
        const payload = {};
        if (updates.name !== undefined) payload.name = updates.name;
        if (updates.description !== undefined) payload.description = updates.description;
        if (updates.instructions !== undefined) payload.instructions = updates.instructions;
        if (updates.category !== undefined) {
          payload.metadata = { category: updates.category };
        }

        const { project } = await updateProjectApi(id, payload);
        const normalized = normalizeServerProject(project);
        setProjects((prev) =>
          sortProjectsByUpdated(prev.map((p) => (p.id === id ? normalized : p))),
        );
        showToast('Project updated.', 'success');
        return normalized;
      } catch (err) {
        showToast(err?.message || 'Unable to update project.', 'warning');
        return null;
      }
    },
    [showToast],
  );

  const toggleArchiveProject = useCallback(
    async (id, currentlyArchived) => {
      try {
        const res = currentlyArchived
          ? await restoreProjectApi(id)
          : await archiveProjectApi(id);
        const normalized = normalizeServerProject(res.project);
        setProjects((prev) =>
          sortProjectsByUpdated(prev.map((p) => (p.id === id ? normalized : p))),
        );
        showToast(normalized.archived ? 'Project archived.' : 'Project restored.');
        return normalized;
      } catch (err) {
        showToast(err?.message || 'Unable to update project status.', 'warning');
        return null;
      }
    },
    [showToast],
  );

  const deleteProject = useCallback(
    async (id) => {
      try {
        await deleteProjectApi(id);
        setProjects((prev) => prev.filter((proj) => proj.id !== id));
        // Conversations & documents are preserved and detached back to general history/library.
        setConversations((prev) =>
          prev.map((conv) => (conv.projectId === id ? { ...conv, projectId: null } : conv)),
        );
        setDocuments((prev) =>
          prev.map((doc) => (doc.projectId === id ? { ...doc, projectId: null } : doc)),
        );
        showToast('Project deleted. Its conversations and documents remain preserved.');
        return true;
      } catch (err) {
        showToast(err?.message || 'Unable to delete project.', 'warning');
        return false;
      }
    },
    [showToast],
  );

  // Persistent Phase 6 document helpers
  const uploadDocument = useCallback(
    async (payload) => {
      const { document } = await uploadDocumentApi(payload);
      const normalized = normalizeServerDocument(document);
      setDocuments((prev) => [normalized, ...prev]);
      showToast(
        normalized.processingStatus === 'failed'
          ? `"${normalized.title}" uploaded, but text extraction failed.`
          : `"${normalized.title}" uploaded and indexed.`,
        normalized.processingStatus === 'failed' ? 'warning' : 'success',
      );
      return normalized;
    },
    [showToast],
  );

  const createDocument = useCallback(
    async (payload) => {
      const { document } = await createDocumentApi(payload);
      const normalized = normalizeServerDocument(document);
      setDocuments((prev) => [normalized, ...prev]);
      showToast(`"${normalized.title}" created.`, 'success');
      return normalized;
    },
    [showToast],
  );

  const updateDocument = useCallback(
    async (id, updates) => {
      const { document } = await updateDocumentApi(id, updates);
      const normalized = normalizeServerDocument(document);
      setDocuments((prev) => prev.map((d) => (d.id === id ? normalized : d)));
      showToast('Document updated.', 'success');
      return normalized;
    },
    [showToast],
  );

  const reprocessDocument = useCallback(
    async (id) => {
      try {
        const { document } = await reprocessDocumentApi(id);
        const normalized = normalizeServerDocument(document);
        setDocuments((prev) => prev.map((d) => (d.id === id ? normalized : d)));
        showToast(
          normalized.processingStatus === 'completed'
            ? 'Document reprocessed successfully.'
            : normalized.processingError || 'Reprocessing failed.',
          normalized.processingStatus === 'completed' ? 'success' : 'warning',
        );
        return normalized;
      } catch (err) {
        showToast(err?.message || 'Unable to reprocess document.', 'warning');
        return null;
      }
    },
    [showToast],
  );

  const downloadDocument = useCallback(
    async (id) => {
      try {
        const { url } = await getDocumentDownloadUrlApi(id);
        window.open(url, '_blank', 'noopener,noreferrer');
      } catch (err) {
        showToast(err?.message || 'Unable to download document.', 'warning');
      }
    },
    [showToast],
  );

  const deleteDocument = useCallback(
    async (id) => {
      try {
        await deleteDocumentApi(id);
        setDocuments((prev) => prev.filter((d) => d.id !== id));
        showToast('Document deleted.');
        return true;
      } catch (err) {
        showToast(err?.message || 'Unable to delete document.', 'warning');
        return false;
      }
    },
    [showToast],
  );

  const reindexDocument = useCallback(
    async (id) => {
      try {
        const res = await reindexSourceApi(id, 'document');
        setDocuments((prev) =>
          prev.map((d) =>
            d.id === id
              ? { ...d, indexingStatus: res.indexingStatus || 'completed', indexingError: null }
              : d,
          ),
        );
        showToast(
          res.skipped ? 'Document index is already up to date.' : `Indexed ${res.chunkCount ?? 0} chunks.`,
          'success',
        );
        return res;
      } catch (err) {
        showToast(err?.message || 'Unable to index document.', 'warning');
        return null;
      }
    },
    [showToast],
  );

  const removeDocumentIndex = useCallback(
    async (id) => {
      try {
        await deleteSourceIndexApi(id, 'document');
        setDocuments((prev) =>
          prev.map((d) =>
            d.id === id ? { ...d, indexingStatus: 'pending', indexingError: null } : d,
          ),
        );
        showToast('Removed from knowledge index. Original document preserved.');
        return true;
      } catch (err) {
        showToast(err?.message || 'Unable to remove document from index.', 'warning');
        return false;
      }
    },
    [showToast],
  );

  const addMemory = useCallback(
    async (data) => {
      try {
        const res = await createMemoryApi({
          content: data.content.trim(),
          category: data.category || 'general_facts',
          scopeType: data.scope || data.scopeType || 'global',
          projectId: (data.scope || data.scopeType) === 'project' ? data.projectId || null : null,
          importance: data.importance ?? 3,
          status: data.status || 'approved',
          sourceSummary: data.sourceSummary || 'Manual entry',
        });
        const created = normalizeServerMemory(res.memory);
        setMemories((prev) => [created, ...prev]);
        showToast('Memory saved.', 'success');
        return created;
      } catch (err) {
        showToast(err?.message || 'Unable to save memory.', 'warning');
        return null;
      }
    },
    [showToast],
  );

  const updateMemory = useCallback(
    async (id, updates) => {
      try {
        const payload = {};
        if (updates.content !== undefined) payload.content = updates.content;
        if (updates.category !== undefined) payload.category = updates.category;
        if (updates.importance !== undefined) payload.importance = updates.importance;
        if (updates.scope !== undefined || updates.scopeType !== undefined) {
          payload.scopeType = updates.scope || updates.scopeType;
          payload.projectId = payload.scopeType === 'project' ? updates.projectId || null : null;
        }
        const res = await updateMemoryApi(id, payload);
        const updated = normalizeServerMemory(res.memory);
        setMemories((prev) => prev.map((m) => (m.id === id ? updated : m)));
        showToast('Memory updated.', 'success');
        return updated;
      } catch (err) {
        showToast(err?.message || 'Unable to update memory.', 'warning');
        return null;
      }
    },
    [showToast],
  );

  const approveMemory = useCallback(
    async (id, options = {}) => {
      try {
        const res = await approveMemoryApi(id, options);
        const approved = normalizeServerMemory(res.memory);
        const superseded = res.supersededMemory ? normalizeServerMemory(res.supersededMemory) : null;
        setMemories((prev) =>
          prev.map((m) => {
            if (m.id === approved.id) return approved;
            if (superseded && m.id === superseded.id) return superseded;
            return m;
          }),
        );
        showToast(
          superseded ? 'Memory approved and previous memory superseded.' : 'Memory approved.',
          'success',
        );
        return approved;
      } catch (err) {
        showToast(err?.message || 'Unable to approve memory.', 'warning');
        return null;
      }
    },
    [showToast],
  );

  const rejectMemory = useCallback(
    async (id, reason = '') => {
      try {
        const res = await rejectMemoryApi(id, reason);
        const rejected = normalizeServerMemory(res.memory);
        setMemories((prev) => prev.map((m) => (m.id === id ? rejected : m)));
        showToast('Candidate rejected.');
        return rejected;
      } catch (err) {
        showToast(err?.message || 'Unable to reject candidate.', 'warning');
        return null;
      }
    },
    [showToast],
  );

  const deleteMemory = useCallback(
    async (id) => {
      try {
        await deleteMemoryApi(id);
        setMemories((prev) => prev.filter((m) => m.id !== id));
        showToast('Memory permanently deleted.');
        return true;
      } catch (err) {
        showToast(err?.message || 'Unable to delete memory.', 'warning');
        return false;
      }
    },
    [showToast],
  );

  const extractMemoriesFromConversation = useCallback(
    async (conversationId, { force = false } = {}) => {
      try {
        const res = await extractMemoriesApi({ conversationId, force });
        if (Array.isArray(res.created) && res.created.length > 0) {
          const created = res.created.map(normalizeServerMemory);
          setMemories((prev) => {
            const existingIds = new Set(prev.map((m) => m.id));
            return [...created.filter((m) => !existingIds.has(m.id)), ...prev];
          });
          showToast(
            `Extracted ${created.length} memory ${created.length === 1 ? 'candidate' : 'candidates'} for review.`,
            'success',
          );
        } else if (res.skipped) {
          showToast(res.reason || 'No new messages to extract.');
        } else {
          showToast('No new durable memory candidates found.');
        }
        return res;
      } catch (err) {
        showToast(err?.message || 'Unable to extract memories.', 'warning');
        return null;
      }
    },
    [showToast],
  );

  const updatePersonalization = useCallback(
    async (updates) => {
      try {
        const res = await updatePersonalizationApi({
          preferredLanguage: updates.preferredLanguage || null,
          responseLength: updates.responseLength || null,
          communicationStyle: updates.communicationStyle || null,
          responseTone: updates.responseTone || null,
          formattingPreference: updates.formattingPreference || null,
          explanationDetail: updates.explanationDetail || null,
          technicalLanguagePreference: updates.technicalLanguagePreference || null,
        });
        const normalized = normalizeServerPersonalization(res?.settings);
        setPersonalization(normalized);
        showToast('Personalization settings saved.', 'success');
        return normalized;
      } catch (err) {
        showToast(err?.message || 'Unable to save personalization settings.', 'warning');
        return null;
      }
    },
    [showToast],
  );

  const saveGlobalInstructions = useCallback(
    async ({ instructions, isEnabled }) => {
      try {
        const res = await replaceGlobalInstructionsApi({ instructions, isEnabled });
        const normalized = normalizeServerGlobalInstructions(res?.instructions);
        setGlobalInstructions(normalized);
        showToast('Global custom instructions saved.', 'success');
        return normalized;
      } catch (err) {
        showToast(err?.message || 'Unable to save global custom instructions.', 'warning');
        return null;
      }
    },
    [showToast],
  );

  const toggleGlobalInstructions = useCallback(
    async (isEnabled) => {
      try {
        const res = await updateGlobalInstructionsApi({ isEnabled });
        const normalized = normalizeServerGlobalInstructions(res?.instructions);
        setGlobalInstructions(normalized);
        showToast(
          isEnabled ? 'Global custom instructions enabled.' : 'Global custom instructions disabled.',
        );
        return normalized;
      } catch (err) {
        showToast(err?.message || 'Unable to update instruction status.', 'warning');
        return null;
      }
    },
    [showToast],
  );

  const clearGlobalInstructions = useCallback(async () => {
    try {
      await deleteGlobalInstructionsApi();
      const cleared = { ...EMPTY_GLOBAL_INSTRUCTIONS, isEnabled: false };
      setGlobalInstructions(cleared);
      showToast('Global custom instructions cleared.');
      return cleared;
    } catch (err) {
      showToast(err?.message || 'Unable to clear global custom instructions.', 'warning');
      return null;
    }
  }, [showToast]);

  const saveProjectInstructions = useCallback(
    async (projectId, { instructions, isEnabled }) => {
      try {
        const res = await replaceProjectInstructionsApi(projectId, { instructions, isEnabled });
        const pi = res?.projectInstructions;
        setProjects((prev) =>
          prev.map((p) =>
            p.id === projectId
              ? {
                  ...p,
                  instructions: pi?.instructions ?? instructions,
                  instructionsEnabled: pi?.isEnabled ?? isEnabled,
                }
              : p,
          ),
        );
        showToast('Project instructions saved.', 'success');
        return pi;
      } catch (err) {
        showToast(err?.message || 'Unable to save project instructions.', 'warning');
        return null;
      }
    },
    [showToast],
  );

  const toggleProjectInstructions = useCallback(
    async (projectId, isEnabled) => {
      try {
        const res = await updateProjectInstructionsApi(projectId, { isEnabled });
        const pi = res?.projectInstructions;
        setProjects((prev) =>
          prev.map((p) =>
            p.id === projectId ? { ...p, instructionsEnabled: pi?.isEnabled ?? isEnabled } : p,
          ),
        );
        showToast(isEnabled ? 'Project instructions enabled.' : 'Project instructions disabled.');
        return pi;
      } catch (err) {
        showToast(err?.message || 'Unable to toggle project instructions.', 'warning');
        return null;
      }
    },
    [showToast],
  );

  const clearProjectInstructions = useCallback(
    async (projectId) => {
      try {
        await deleteProjectInstructionsApi(projectId);
        setProjects((prev) =>
          prev.map((p) =>
            p.id === projectId ? { ...p, instructions: '', instructionsEnabled: false } : p,
          ),
        );
        showToast('Project instructions cleared.');
        return true;
      } catch (err) {
        showToast(err?.message || 'Unable to clear project instructions.', 'warning');
        return false;
      }
    },
    [showToast],
  );

  const updateSettings = useCallback((updates) => {
    setSettings((prev) => ({ ...prev, ...updates }));
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  const resetWorkspaceState = useCallback(() => {
    stopGeneration();
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    setConversations([]);
    setConversationsError('');
    setConversationLoadError('');
    setLoadingConversationId(null);
    setProjects([]);
    setProjectsError('');
    setLoadingProjectId(null);
    setDocuments([]);
    setDocumentsError('');
    setMemories([]);
    setMemoriesError('');
    setPersonalization({ ...EMPTY_PERSONALIZATION });
    setGlobalInstructions({ ...EMPTY_GLOBAL_INSTRUCTIONS });
    setPersonalizationError('');
    setNotifications(INITIAL_NOTIFICATIONS);
    setSettings({ ...INITIAL_SETTINGS, selectedModel: '' });
    setModels([]);
    setProviderStatus(null);
    setModelsError('');
    setGeneratingConvId(null);
    setToasts([]);
  }, [stopGeneration]);

  return (
    <AppContext.Provider
      value={{
        conversations,
        conversationsLoading,
        conversationsError,
        refreshConversations,
        loadConversation,
        loadingConversationId,
        conversationLoadError,
        searchConversations,
        assignConversationToProject,
        projects,
        projectsLoading,
        projectsError,
        loadingProjectId,
        refreshProjects,
        loadProject,
        createProject,
        updateProject,
        toggleArchiveProject,
        deleteProject,
        documents,
        documentsLoading,
        documentsError,
        refreshDocuments,
        uploadDocument,
        createDocument,
        updateDocument,
        reprocessDocument,
        reindexDocument,
        removeDocumentIndex,
        downloadDocument,
        deleteDocument,
        memories,
        memoriesLoading,
        memoriesError,
        refreshMemories,
        notifications,
        personalization,
        globalInstructions,
        personalizationLoading,
        personalizationError,
        refreshPersonalization,
        settings,
        models,
        providerStatus,
        modelsLoading,
        modelsError,
        refreshModels,
        generatingConvId,
        stopGeneration,
        toasts,
        showToast,
        dismissToast,
        getSelectedModelObj,
        createConversation,
        sendMessage,
        regenerateMessage,
        editUserMessage,
        continueAssistantMessage,
        deleteChatMessage,
        submitMessageFeedback,
        renameConversation,
        toggleArchiveConversation,
        deleteConversation,
        addMemory,
        updateMemory,
        approveMemory,
        rejectMemory,
        deleteMemory,
        extractMemoriesFromConversation,
        updatePersonalization,
        saveGlobalInstructions,
        toggleGlobalInstructions,
        clearGlobalInstructions,
        saveProjectInstructions,
        toggleProjectInstructions,
        clearProjectInstructions,
        updateSettings,
        markAllNotificationsRead,
        resetWorkspaceState,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used inside an AppProvider');
  }
  return context;
}
