import { useEffect, useRef } from 'react';
import { Link, useParams } from 'react-router';
import { useApp } from '../contexts/AppContext.jsx';
import ChatComposer from '../components/chat/ChatComposer.jsx';
import MessageBubble from '../components/chat/MessageBubble.jsx';
import TypingIndicator from '../components/chat/TypingIndicator.jsx';
import EmptyState from '../components/common/EmptyState.jsx';

export default function ChatPage() {
  const { conversationId } = useParams();
  const {
    conversations,
    projects,
    generatingConvId,
    getSelectedModelObj,
    sendMessage,
    regenerateMessage,
  } = useApp();

  const endRef = useRef(null);
  const conversation = conversations.find((c) => c.id === conversationId);
  const isGenerating = generatingConvId === conversationId;
  const activeModel = getSelectedModelObj();

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [conversation?.messages.length, isGenerating]);

  if (!conversation) {
    return (
      <div className="winx-page-container winx-page-container-narrow">
        <EmptyState
          title="Conversation not found"
          description="This conversation may have been deleted or does not exist in local state."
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
          {linkedProject && (
            <div className="winx-chat-context-bar">
              <span>
                Project context: <strong>{linkedProject.name}</strong>
              </span>
              <Link to={`/projects/${linkedProject.id}`}>Open workspace</Link>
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
                onRegenerate={
                  msg.role === 'assistant'
                    ? (msgId) => regenerateMessage(conversation.id, msgId)
                    : undefined
                }
              />
            ))
          )}

          {isGenerating && <TypingIndicator modelName={activeModel.name} />}
          <div ref={endRef} />
        </div>
      </div>

      <div className="winx-chat-composer-dock">
        <div className="winx-chat-composer-dock-inner">
          <ChatComposer
            onSend={(text, attachments) => sendMessage(conversation.id, text, attachments)}
            disabled={isGenerating}
            showModelSelector={false}
          />
        </div>
      </div>
    </div>
  );
}
