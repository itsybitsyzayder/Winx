import { useState } from 'react';
import { Check, Copy, RefreshCw } from 'lucide-react';
import { useApp } from '../../contexts/AppContext.jsx';

export default function MessageBubble({ message, onRegenerate, isBusy }) {
  const { settings, showToast } = useApp();
  const [copied, setCopied] = useState(false);

  const isUser = message.role === 'user';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      showToast('Copied to clipboard.', 'success');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast('Clipboard access was blocked by the browser.', 'warning');
    }
  };

  if (isUser) {
    return (
      <div className="winx-msg-user">
        <div className="winx-msg-user-content">{message.content}</div>
        <div className="winx-msg-meta">
          {settings.showTimestamps && message.timestamp && <span>{message.timestamp}</span>}
          <span className="winx-msg-actions">
            <button
              type="button"
              className="winx-icon-btn winx-icon-btn-sm"
              onClick={handleCopy}
              title="Copy message"
              aria-label="Copy message"
            >
              {copied ? <Check size={13} /> : <Copy size={13} />}
            </button>
          </span>
        </div>
      </div>
    );
  }

  return (
    <article className="winx-msg-assistant">
      <div className="winx-msg-author">
        <span>Winx</span>
        {message.model && <span className="winx-text-muted">· {message.model}</span>}
      </div>

      <div className="winx-msg-assistant-content">{message.content}</div>

      <div className="winx-msg-meta">
        {settings.showTimestamps && message.timestamp && <span>{message.timestamp}</span>}
        <span className="winx-msg-actions">
          <button
            type="button"
            className="winx-icon-btn winx-icon-btn-sm"
            onClick={handleCopy}
            title="Copy response"
            aria-label="Copy response"
          >
            {copied ? <Check size={13} /> : <Copy size={13} />}
          </button>

          {onRegenerate && (
            <button
              type="button"
              className="winx-icon-btn winx-icon-btn-sm"
              onClick={() => onRegenerate(message.id)}
              disabled={isBusy}
              title="Regenerate response"
              aria-label="Regenerate response"
            >
              <RefreshCw size={13} />
            </button>
          )}
        </span>
      </div>
    </article>
  );
}
