import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useApp } from '../contexts/AppContext.jsx';
import { SUGGESTED_PROMPTS } from '../utils/mockData.js';
import ChatComposer from '../components/chat/ChatComposer.jsx';

export default function HomePage() {
  const { createConversation, models, modelsLoading, modelsError } = useApp();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);

  const noModelsAvailable = !modelsLoading && models.length === 0;

  const handleSend = async (text, attachments) => {
    if (creating) return;
    setCreating(true);
    try {
      const newId = await createConversation(text, { attachments });
      if (newId) {
        navigate(`/chat/${newId}`);
      }
    } finally {
      setCreating(false);
    }
  };

  const handlePromptClick = async (promptText) => {
    if (noModelsAvailable || creating) return;
    setCreating(true);
    try {
      const newId = await createConversation(promptText);
      if (newId) {
        navigate(`/chat/${newId}`);
      }
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="winx-home-wrap">
      <div className="winx-home-hero">
        <h2 className="winx-home-title">Good to see you.</h2>
        <p className="winx-home-subtitle">
          Start a conversation, draft a scene, or explore notes from your projects.
        </p>
      </div>

      {noModelsAvailable && (
        <div className="winx-notice w-100 mb-3" role="status">
          {modelsError ||
            'No AI provider keys are configured yet. Add OPENAI_API_KEY and/or GEMINI_API_KEY in backend/.env and restart the backend.'}
        </div>
      )}

      <ChatComposer onSend={handleSend} disabled={creating} showModelSelector />

      <div className="winx-prompt-list" aria-label="Suggested prompts">
        <div className="winx-prompt-list-label">Suggestions</div>
        {SUGGESTED_PROMPTS.map((item) => (
          <button
            key={item.title}
            type="button"
            className="winx-prompt-row"
            disabled={noModelsAvailable || creating}
            onClick={() => handlePromptClick(item.prompt)}
          >
            <span className="winx-prompt-row-title">{item.title}</span>
            <span className="winx-prompt-row-desc">{item.description}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
