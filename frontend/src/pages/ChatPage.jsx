import { useEffect, useRef } from 'react';
import { Link, useParams } from 'react-router';
import { Download } from 'lucide-react';
import { useApp } from '../contexts/AppContext.jsx';
import { exportConversationApi } from '../services/api.js';
import ChatComposer from '../components/chat/ChatComposer.jsx';
import MessageBubble from '../components/chat/MessageBubble.jsx';
import EmptyState from '../components/common/EmptyState.jsx';

export default function ChatPage() {
  const { conversationId } = useParams();
  const {
    conversations,
    projects,
    generatingConvId,
    loadingConversationId,
    conversationLoadError,
    loadConversation,
    stopGeneration,
    sendMessage,
    regenerateMessage,
    editUserMessage,
    continueAssistantMessage,
    deleteChatMessage,
    submitMessageFeedback,
    showToast,
  } = useApp();

  const endRef = useRef(null);
  const conversation = conversations.find((c) => c.id === conversationId);
  const isGenerating = generatingConvId === conversationId;
  const isLoadingMessages = loadingConversationId === conversationId;

  useEffect(() => {
    if (conversationId) {
      loadConversation(conversationId);
    }
  }, [conversationId, loadConversation]);

  const lastMsgContentLen =
    conversation?.messages[conversation.messages.length - 1]?.content?.length ?? 0;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [conversation?.messages.length, lastMsgContentLen, isGenerating]);

  const handleExport = async (format) => {
    try {
      const filename = await exportConversationApi(conversationId, format);
      showToast(`Exported ${filename}`, 'success');
    } catch (err) {
      showToast(err?.message || 'Unable to export conversation.', 'warning');
    }
  };

  if (isLoadingMessages && (!conversation || !conversation.messagesLoaded)) {
    return (
      <div className="winx-page-container winx-page-container-narrow">
        <div className="winx-typing-line py-4">Loading conversation…</div>
      </div>
    );
  }

  if (!conversation) {
    return (
      <div className="winx-page-container winx-page-container-narrow">
        <EmptyState
          title="Conversation not found"
          description={
            conversationLoadError ||
            'This conversation may have been deleted or does not exist.'
          }
          action={
            <Link to="/" className="winx-btn winx-btn-primary">
              Start a New Chat
            </Link>
          }
        />
      </div>
    );
  }

  const linkedProject = conversation.projectId
    ? projects.find((p) => p.id === conversation.projectId)
    : null;

  return (
    <div className="winx-chat-layout">
      <div className="winx-chat-messages">
        <div className="winx-chat-inner">
          <div className="winx-chat-context-bar">
            <span>
              {linkedProject ? (
                <>
                  Project context: <strong>{linkedProject.name}</strong>{' '}
                  <Link to={`/projects/${linkedProject.id}`} className="ms-2">
                    Open workspace
                  </Link>
                </>
              ) : (
                <span>General conversation</span>
              )}
            </span>
            {conversation.messages.length > 0 && (
              <div className="d-flex align-items-center gap-2">
                <button
                  type="button"
                  className="winx-btn winx-btn-ghost winx-btn-sm py-0"
                  onClick={() => handleExport('md')}
                  title="Export conversation as Markdown"
                >
                  <Download size={13} />
                  <span>.md</span>
                </button>
                <button
                  type="button"
                  className="winx-btn winx-btn-ghost winx-btn-sm py-0"
                  onClick={() => handleExport('txt')}
                  title="Export conversation as plain text"
                >
                  <Download size={13} />
                  <span>.txt</span>
                </button>
              </div>
            )}
          </div>

          {conversationLoadError && (
            <div className="winx-notice" role="alert">
              {conversationLoadError}
            </div>
          )}

          {conversation.messages.length === 0 ? (
            <p className="winx-text-secondary text-center py-5 mb-0">
              Send a message below to begin this conversation.
            </p>
          ) : (
            conversation.messages.map((msg) => (
              <MessageBubble
                key={msg.id}
                message={msg}
                isBusy={isGenerating}
                onEdit={
                  msg.role === 'user'
                    ? (msgId, newContent) => editUserMessage(conversation.id, msgId, newContent)
                    : undefined
                }
                onDelete={
                  msg.role === 'user'
                    ? (msgId) => deleteChatMessage(conversation.id, msgId)
                    : undefined
                }
                onRegenerate={
                  msg.role === 'assistant'
                    ? (msgId) => regenerateMessage(conversation.id, msgId)
                    : undefined
                }
                onContinue={
                  msg.role === 'assistant'
                    ? (msgId) => continueAssistantMessage(conversation.id, msgId)
                    : undefined
                }
                onFeedback={
                  msg.role === 'assistant'
                    ? (msgId, rating, reason) =>
                        submitMessageFeedback(conversation.id, msgId, rating, reason)
                    : undefined
                }
              />
            ))
          )}

          <div ref={endRef} />
        </div>
      </div>

      <div className="winx-chat-composer-dock">
        <div className="winx-chat-composer-dock-inner">
          <ChatComposer
            onSend={(text, attachments) => sendMessage(conversation.id, text, attachments)}
            onStop={stopGeneration}
            isGenerating={isGenerating}
            showModelSelector={false}
          />
        </div>
      </div>
    </div>
  );
}
