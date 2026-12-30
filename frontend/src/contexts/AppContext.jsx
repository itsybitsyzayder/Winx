import { createContext, useCallback, useContext, useRef, useState } from 'react';
import {
  INITIAL_CONVERSATIONS,
  INITIAL_DOCUMENTS,
  INITIAL_MEMORIES,
  INITIAL_NOTIFICATIONS,
  INITIAL_PERSONALIZATION,
  INITIAL_PROJECTS,
  INITIAL_SETTINGS,
  MOCK_MODELS,
  formatTimeNow,
  generateMockAssistantReply,
} from '../utils/mockData.js';

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [conversations, setConversations] = useState(INITIAL_CONVERSATIONS);
  const [projects, setProjects] = useState(INITIAL_PROJECTS);
  const [documents, setDocuments] = useState(INITIAL_DOCUMENTS);
  const [memories, setMemories] = useState(INITIAL_MEMORIES);
  const [notifications, setNotifications] = useState(INITIAL_NOTIFICATIONS);
  const [personalization, setPersonalization] = useState(INITIAL_PERSONALIZATION);
  const [settings, setSettings] = useState(INITIAL_SETTINGS);
  const [generatingConvId, setGeneratingConvId] = useState(null);
  const [toasts, setToasts] = useState([]);

  const timersRef = useRef([]);

  const showToast = useCallback((message, variant = 'info') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, message, variant }]);
    const timer = window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
    timersRef.current.push(timer);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const getSelectedModelObj = useCallback(() => {
    return MOCK_MODELS.find((m) => m.id === settings.selectedModel) || MOCK_MODELS[0];
  }, [settings.selectedModel]);

  const scheduleMockReply = useCallback(
    (conversationId, userText, variantIndex = 0, replaceMessageId = null) => {
      const modelName = getSelectedModelObj().name;
      setGeneratingConvId(conversationId);

      const timer = window.setTimeout(() => {
        const replyContent = generateMockAssistantReply(userText, modelName, variantIndex);
        const now = formatTimeNow();

        setConversations((prev) =>
          prev.map((conv) => {
            if (conv.id !== conversationId) return conv;
            if (replaceMessageId) {
              return {
                ...conv,
                updatedAt: now,
                messages: conv.messages.map((m) =>
                  m.id === replaceMessageId
                    ? { ...m, content: replyContent, model: modelName, timestamp: now }
                    : m,
                ),
              };
            }
            return {
              ...conv,
              updatedAt: now,
              messages: [
                ...conv.messages,
                {
                  id: `msg-${Date.now()}`,
                  role: 'assistant',
                  model: modelName,
                  content: replyContent,
                  timestamp: now,
                },
              ],
            };
          }),
        );
        setGeneratingConvId((current) => (current === conversationId ? null : current));
      }, 650);

      timersRef.current.push(timer);
    },
    [getSelectedModelObj],
  );

  const createConversation = useCallback(
    (initialText, options = {}) => {
      const trimmed = initialText.trim();
      const id = `conv-${Date.now()}`;
      const title =
        options.title ||
        (trimmed.length > 44 ? `${trimmed.slice(0, 44).trim()}…` : trimmed || 'New conversation');
      const now = formatTimeNow();

      const attachmentsSuffix =
        options.attachments && options.attachments.length > 0
          ? `\n\n[Attached locally: ${options.attachments.map((a) => a.name).join(', ')}]`
          : '';

      const userMessage = {
        id: `msg-${Date.now()}-u`,
        role: 'user',
        content: `${trimmed}${attachmentsSuffix}`,
        timestamp: now,
      };

      const newConv = {
        id,
        title,
        projectId: options.projectId || null,
        updatedAt: now,
        archived: false,
        messages: trimmed ? [userMessage] : [],
      };

      setConversations((prev) => [newConv, ...prev]);

      if (trimmed) {
        scheduleMockReply(id, trimmed, 0);
      }

      return id;
    },
    [scheduleMockReply],
  );

  const sendMessage = useCallback(
    (conversationId, text, attachments = []) => {
      const trimmed = text.trim();
      if (!trimmed && attachments.length === 0) return;

      const now = formatTimeNow();
      const attachmentsSuffix =
        attachments.length > 0
          ? `\n\n[Attached locally: ${attachments.map((a) => a.name).join(', ')}]`
          : '';

      const userMessage = {
        id: `msg-${Date.now()}-u`,
        role: 'user',
        content: `${trimmed || 'Shared attachment(s)'}${attachmentsSuffix}`,
        timestamp: now,
      };

      setConversations((prev) =>
        prev.map((conv) =>
          conv.id === conversationId
            ? { ...conv, updatedAt: now, messages: [...conv.messages, userMessage] }
            : conv,
        ),
      );

      scheduleMockReply(conversationId, trimmed || 'attachment preview', 0);
    },
    [scheduleMockReply],
  );

  const regenerateMessage = useCallback(
    (conversationId, assistantMessageId) => {
      const conv = conversations.find((c) => c.id === conversationId);
      if (!conv) return;
      const idx = conv.messages.findIndex((m) => m.id === assistantMessageId);
      const precedingUser = [...conv.messages.slice(0, idx)]
        .reverse()
        .find((m) => m.role === 'user');
      scheduleMockReply(
        conversationId,
        precedingUser?.content || conv.title,
        1,
        assistantMessageId,
      );
      showToast('Regenerating mock assistant response…');
    },
    [conversations, scheduleMockReply, showToast],
  );

  const renameConversation = useCallback(
    (id, newTitle) => {
      const trimmed = newTitle.trim();
      if (!trimmed) return;
      setConversations((prev) =>
        prev.map((conv) => (conv.id === id ? { ...conv, title: trimmed } : conv)),
      );
      showToast('Conversation renamed.', 'success');
    },
    [showToast],
  );

  const toggleArchiveConversation = useCallback(
    (id) => {
      setConversations((prev) =>
        prev.map((conv) => {
          if (conv.id !== id) return conv;
          const next = !conv.archived;
          showToast(next ? 'Conversation archived.' : 'Conversation restored.');
          return { ...conv, archived: next };
        }),
      );
    },
    [showToast],
  );

  const deleteConversation = useCallback(
    (id) => {
      setConversations((prev) => prev.filter((conv) => conv.id !== id));
      showToast('Conversation deleted.');
    },
    [showToast],
  );

  const createProject = useCallback(
    (data) => {
      const newProject = {
        id: `proj-${Date.now()}`,
        name: data.name.trim(),
        description: data.description.trim() || 'No description provided yet.',
        category: data.category || 'General',
        instructions: data.instructions?.trim() || '',
        updatedAt: 'Just now',
      };
      setProjects((prev) => [newProject, ...prev]);
      showToast(`Project "${newProject.name}" created (local state).`, 'success');
      return newProject;
    },
    [showToast],
  );

  const updateProject = useCallback(
    (id, updates) => {
      setProjects((prev) =>
        prev.map((proj) =>
          proj.id === id ? { ...proj, ...updates, updatedAt: 'Just now' } : proj,
        ),
      );
      showToast('Project updated.', 'success');
    },
    [showToast],
  );

  const deleteProject = useCallback(
    (id) => {
      setProjects((prev) => prev.filter((proj) => proj.id !== id));
      setConversations((prev) =>
        prev.map((conv) => (conv.projectId === id ? { ...conv, projectId: null } : conv)),
      );
      showToast('Project deleted from local state.');
    },
    [showToast],
  );

  const addDocument = useCallback(
    (doc) => {
      const newDoc = {
        id: `doc-${Date.now()}`,
        title: doc.title,
        projectId: doc.projectId || null,
        type: doc.type || 'Document',
        format: doc.format || 'TXT',
        wordCount: doc.wordCount || 0,
        size: doc.size || '12 KB',
        updatedAt: 'Just now',
        status: 'Local demo',
      };
      setDocuments((prev) => [newDoc, ...prev]);
      showToast(`"${newDoc.title}" added to local library preview.`, 'success');
    },
    [showToast],
  );

  const deleteDocument = useCallback(
    (id) => {
      setDocuments((prev) => prev.filter((d) => d.id !== id));
      showToast('Document removed from local preview.');
    },
    [showToast],
  );

  const addMemory = useCallback(
    (data) => {
      const newMem = {
        id: `mem-${Date.now()}`,
        content: data.content.trim(),
        category: data.category || 'General',
        scope: data.scope || 'global',
        projectId: data.scope === 'project' ? data.projectId || null : null,
        source: 'Manual entry',
        updatedAt: 'Just now',
      };
      setMemories((prev) => [newMem, ...prev]);
      showToast('Memory entry added (local state).', 'success');
    },
    [showToast],
  );

  const updateMemory = useCallback(
    (id, updates) => {
      setMemories((prev) =>
        prev.map((m) => (m.id === id ? { ...m, ...updates, updatedAt: 'Just now' } : m)),
      );
      showToast('Memory entry updated.', 'success');
    },
    [showToast],
  );

  const deleteMemory = useCallback(
    (id) => {
      setMemories((prev) => prev.filter((m) => m.id !== id));
      showToast('Memory entry deleted.');
    },
    [showToast],
  );

  const updatePersonalization = useCallback(
    (updates) => {
      setPersonalization((prev) => ({ ...prev, ...updates }));
      showToast('Personalization preferences updated (local state).', 'success');
    },
    [showToast],
  );

  const updateSettings = useCallback((updates) => {
    setSettings((prev) => ({ ...prev, ...updates }));
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  return (
    <AppContext.Provider
      value={{
        conversations,
        projects,
        documents,
        memories,
        notifications,
        personalization,
        settings,
        models: MOCK_MODELS,
        generatingConvId,
        toasts,
        showToast,
        dismissToast,
        getSelectedModelObj,
        createConversation,
        sendMessage,
        regenerateMessage,
        renameConversation,
        toggleArchiveConversation,
        deleteConversation,
        createProject,
        updateProject,
        deleteProject,
        addDocument,
        deleteDocument,
        addMemory,
        updateMemory,
        deleteMemory,
        updatePersonalization,
        updateSettings,
        markAllNotificationsRead,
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
