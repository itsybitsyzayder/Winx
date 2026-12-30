import { useNavigate } from 'react-router';
import { useApp } from '../contexts/AppContext.jsx';
import { SUGGESTED_PROMPTS } from '../utils/mockData.js';
import ChatComposer from '../components/chat/ChatComposer.jsx';

export default function HomePage() {
  const { createConversation } = useApp();
  const navigate = useNavigate();

  const handleSend = (text, attachments) => {
    const newId = createConversation(text, { attachments });
    navigate(`/chat/${newId}`);
  };

  const handlePromptClick = (promptText) => {
    const newId = createConversation(promptText);
    navigate(`/chat/${newId}`);
  };

  return (
    <div className="winx-home-wrap">
      <div className="winx-home-hero">
        <h2 className="winx-home-title">Good to see you.</h2>
        <p className="winx-home-subtitle">
          Start a conversation, draft a scene, or explore notes from your projects.
        </p>
      </div>

      <ChatComposer onSend={handleSend} showModelSelector />

      <div className="winx-prompt-list" aria-label="Suggested prompts">
        <div className="winx-prompt-list-label">Suggestions</div>
        {SUGGESTED_PROMPTS.map((item) => (
          <button
            key={item.title}
            type="button"
            className="winx-prompt-row"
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
