import { useState } from 'react';
import {
  Check,
  Copy,
  CornerDownRight,
  Pencil,
  RefreshCw,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext.jsx';
import MarkdownRenderer from '../common/MarkdownRenderer.jsx';

export default function MessageBubble({
  message,
  onRegenerate,
  onContinue,
  onEdit,
  onDelete,
  onFeedback,
  isBusy,
}) {
  const { settings, showToast } = useApp();
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editDraft, setEditDraft] = useState(message.content || '');
  const [savingEdit, setSavingEdit] = useState(false);

  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackRating, setFeedbackRating] = useState(message.feedback?.rating || '');
  const [feedbackReason, setFeedbackReason] = useState(message.feedback?.reason || '');

  const isUser = message.role === 'user';
  const isStreaming = message.status === 'streaming';
  const isError = message.status === 'error' || message.status === 'failed';
  const isStopped = message.status === 'stopped' || message.status === 'interrupted';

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

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editDraft.trim() || savingEdit || !onEdit) return;
    setSavingEdit(true);
    try {
      const ok = await onEdit(message.id, editDraft.trim());
      if (ok) setEditing(false);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleQuickFeedback = async (rating) => {
    if (!onFeedback) return;
    setFeedbackRating(rating);
    if (rating === 'negative') {
      setFeedbackOpen(true);
      return;
    }
    await onFeedback(message.id, rating, '');
    setFeedbackOpen(false);
  };

  const handleSubmitFeedbackReason = async (e) => {
    e.preventDefault();
    if (!onFeedback || !feedbackRating) return;
    await onFeedback(message.id, feedbackRating, feedbackReason);
    setFeedbackOpen(false);
  };

  if (isUser) {
    return (
      <div className="winx-msg-user">
        {editing ? (
          <form onSubmit={handleSaveEdit} className="w-100" style={{ maxWidth: '640px' }}>
            <textarea
              className="winx-textarea mb-2"
              rows={3}
              value={editDraft}
              disabled={savingEdit}
              onChange={(e) => setEditDraft(e.target.value)}
              aria-label="Edit user message"
              autoFocus
            />
            <div className="d-flex align-items-center justify-content-between gap-2 flex-wrap">
              <span className="winx-list-meta">
                Saving replaces messages after this turn and restarts generation.
              </span>
              <div className="d-flex align-items-center gap-2">
                <button
                  type="button"
                  className="winx-btn winx-btn-secondary winx-btn-sm"
                  disabled={savingEdit}
                  onClick={() => {
                    setEditing(false);
                    setEditDraft(message.content || '');
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="winx-btn winx-btn-primary winx-btn-sm"
                  disabled={savingEdit || !editDraft.trim()}
                >
                  {savingEdit ? 'Sending…' : 'Save & Send'}
                </button>
              </div>
            </div>
          </form>
        ) : (
          <>
            <div className="winx-msg-user-content">
              <MarkdownRenderer content={message.content} />
            </div>
            <div className="winx-msg-meta">
              {settings.showTimestamps && message.timestamp && <span>{message.timestamp}</span>}
              <span className="winx-msg-actions">
                {onEdit && (
                  <button
                    type="button"
                    className="winx-icon-btn winx-icon-btn-sm"
                    disabled={isBusy}
                    onClick={() => {
                      setEditDraft(message.content || '');
                      setEditing(true);
                    }}
                    title="Edit message"
                    aria-label="Edit message"
                  >
                    <Pencil size={13} />
                  </button>
                )}
                <button
                  type="button"
                  className="winx-icon-btn winx-icon-btn-sm"
                  onClick={handleCopy}
                  title="Copy message"
                  aria-label="Copy message"
                >
                  {copied ? <Check size={13} /> : <Copy size={13} />}
                </button>
                {onDelete && (
                  <button
                    type="button"
                    className="winx-icon-btn winx-icon-btn-sm winx-icon-btn-danger"
                    disabled={isBusy}
                    onClick={() => onDelete(message.id)}
                    title="Delete message"
                    aria-label="Delete message"
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </span>
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <article className="winx-msg-assistant">
      <div className="winx-msg-author">
        <span>Winx</span>
        {message.model && <span className="winx-text-muted">· {message.model}</span>}
        {isStopped && <span className="winx-text-muted">· Stopped</span>}
      </div>

      {isStreaming && !message.content ? (
        <div className="winx-typing-line">Generating response…</div>
      ) : (
        message.content && (
          <div className="winx-msg-assistant-content">
            <MarkdownRenderer content={message.content} />
          </div>
        )
      )}

      {!isError && Array.isArray(message.sources) && message.sources.length > 0 && (
        <div className="winx-notice mt-2 w-100" aria-label="Retrieved sources">
          <div className="winx-list-meta mb-1">Sources used</div>
          <div className="d-flex flex-wrap gap-2">
            {message.sources.map((src, idx) => {
              const label =
                src.sourceType === 'chapter' && src.chapterNumber !== null
                  ? `Ch. ${src.chapterNumber}: ${src.title}`
                  : src.title;
              return (
                <span key={`${src.sourceId}-${src.chunkIndex}-${idx}`} className="winx-tag">
                  {label}
                  {src.heading ? ` · ${src.heading}` : ''}
                </span>
              );
            })}
          </div>
        </div>
      )}

      {isError && (
        <div className="winx-notice mt-2 w-100" role="alert">
          <div className="winx-field-error mt-0 mb-2">{message.error || 'Generation failed.'}</div>
          {onRegenerate && (
            <button
              type="button"
              className="winx-btn winx-btn-secondary winx-btn-sm"
              disabled={isBusy}
              onClick={() => onRegenerate(message.id)}
            >
              <RefreshCw size={13} />
              Retry
            </button>
          )}
        </div>
      )}

      {!isStreaming && !isError && (
        <div className="winx-msg-meta">
          {settings.showTimestamps && message.timestamp && <span>{message.timestamp}</span>}
          <span className="winx-msg-actions">
            {message.content && (
              <button
                type="button"
                className="winx-icon-btn winx-icon-btn-sm"
                onClick={handleCopy}
                title="Copy response"
                aria-label="Copy response"
              >
                {copied ? <Check size={13} /> : <Copy size={13} />}
              </button>
            )}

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

            {onContinue && message.content && (
              <button
                type="button"
                className="winx-icon-btn winx-icon-btn-sm"
                onClick={() => onContinue(message.id)}
                disabled={isBusy}
                title="Continue generating"
                aria-label="Continue generating"
              >
                <CornerDownRight size={13} />
              </button>
            )}

            {onFeedback && message.content && (
              <>
                <button
                  type="button"
                  className={`winx-icon-btn winx-icon-btn-sm ${
                    message.feedback?.rating === 'positive' ? 'is-active' : ''
                  }`}
                  onClick={() => handleQuickFeedback('positive')}
                  title="Helpful response"
                  aria-label="Helpful response"
                >
                  <ThumbsUp size={13} />
                </button>
                <button
                  type="button"
                  className={`winx-icon-btn winx-icon-btn-sm ${
                    message.feedback?.rating === 'negative' ? 'is-active' : ''
                  }`}
                  onClick={() => handleQuickFeedback('negative')}
                  title="Unhelpful response"
                  aria-label="Unhelpful response"
                >
                  <ThumbsDown size={13} />
                </button>
              </>
            )}
          </span>
        </div>
      )}

      {feedbackOpen && (
        <form onSubmit={handleSubmitFeedbackReason} className="winx-notice mt-2 w-100">
          <label className="winx-label small mb-1">Optional feedback note (private record)</label>
          <div className="d-flex gap-2">
            <input
              type="text"
              className="winx-input"
              maxLength={1000}
              placeholder="What could be improved?"
              value={feedbackReason}
              onChange={(e) => setFeedbackReason(e.target.value)}
            />
            <button type="submit" className="winx-btn winx-btn-primary winx-btn-sm">
              Save
            </button>
            <button
              type="button"
              className="winx-btn winx-btn-ghost winx-btn-sm"
              onClick={() => setFeedbackOpen(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </article>
  );
}
