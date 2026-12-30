import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Paperclip, Square, Type, X } from 'lucide-react';
import { useApp } from '../../contexts/AppContext.jsx';
import FormattingToolbar from '../common/FormattingToolbar.jsx';
import { handleMarkdownShortcutKeyDown } from '../../utils/markdownShortcuts.js';

export default function ChatComposer({
  onSend,
  onStop,
  isGenerating = false,
  placeholder = 'Write a message…',
  disabled = false,
  showModelSelector = true,
  initialValue = '',
}) {
  const { models, modelsLoading, settings, updateSettings, showToast } = useApp();
  const [text, setText] = useState(initialValue);
  const [attachments, setAttachments] = useState([]);
  const [showFormatting, setShowFormatting] = useState(false);
  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (initialValue) {
      setText(initialValue);
    }
  }, [initialValue]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [text]);

  const noModelsAvailable = !modelsLoading && models.length === 0;
  const isBlocked = disabled || isGenerating || noModelsAvailable;

  const handleSubmit = (e) => {
    if (e) e.preventDefault();
    if (isBlocked) return;
    if (!text.trim() && attachments.length === 0) return;

    onSend(text, attachments);
    setText('');
    setAttachments([]);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e) => {
    if (handleMarkdownShortcutKeyDown(e, { value: text, onChange: setText, textareaRef })) {
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && settings.sendOnEnter) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleFileChange = (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const next = files.map((file) => ({
      id: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: file.name,
      size: `${Math.max(1, Math.round(file.size / 1024))} KB`,
    }));

    setAttachments((prev) => [...prev, ...next]);
    showToast(`Attached ${files.length} file(s) locally. Use Library to upload persistent documents.`);
    e.target.value = '';
  };

  const removeAttachment = (id) => {
    setAttachments((prev) => prev.filter((item) => item.id !== id));
  };

  const canSend = !isBlocked && (text.trim().length > 0 || attachments.length > 0);

  return (
    <form className="winx-composer" onSubmit={handleSubmit}>
      {attachments.length > 0 && (
        <div className="winx-composer-attachments">
          {attachments.map((file) => (
            <span key={file.id} className="winx-attachment-chip">
              <Paperclip size={12} />
              <span>{file.name}</span>
              <span className="winx-text-muted">({file.size})</span>
              <button
                type="button"
                className="winx-icon-btn winx-icon-btn-sm"
                onClick={() => removeAttachment(file.id)}
                aria-label={`Remove ${file.name}`}
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}

      {showFormatting && (
        <div className="pb-2 mb-1 border-bottom" style={{ borderColor: 'var(--border-subtle)' }}>
          <FormattingToolbar
            textareaRef={textareaRef}
            value={text}
            onChange={setText}
            disabled={disabled || isGenerating}
          />
        </div>
      )}

      <textarea
        ref={textareaRef}
        className="winx-composer-textarea"
        rows={1}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={
          noModelsAvailable
            ? 'Configure OPENAI_API_KEY or GEMINI_API_KEY in backend/.env to start chatting…'
            : placeholder
        }
        disabled={disabled || isGenerating}
        aria-label="Message input"
      />

      <div className="winx-composer-toolbar">
        <div className="d-flex align-items-center gap-2 flex-wrap">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="d-none"
            onChange={handleFileChange}
          />
          <button
            type="button"
            className="winx-btn winx-btn-ghost winx-btn-sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={isGenerating}
            title="Attach file"
          >
            <Paperclip size={14} />
            <span>Attach</span>
          </button>

          <button
            type="button"
            className={`winx-btn winx-btn-ghost winx-btn-sm ${showFormatting ? 'is-active' : ''}`}
            onClick={() => setShowFormatting((prev) => !prev)}
            disabled={isGenerating}
            title="Toggle Markdown formatting toolbar (Ctrl+B, Ctrl+I, Ctrl+K)"
            aria-pressed={showFormatting}
          >
            <Type size={14} />
            <span className="d-none d-sm-inline">Format</span>
          </button>

          {showModelSelector && (
            <select
              aria-label="Select model in composer"
              className="winx-select winx-select-inline"
              value={settings.selectedModel}
              disabled={modelsLoading || models.length === 0 || isGenerating}
              onChange={(e) => updateSettings({ selectedModel: e.target.value })}
            >
              {modelsLoading ? (
                <option value="">Loading models…</option>
              ) : models.length === 0 ? (
                <option value="">No models configured</option>
              ) : (
                models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName} ({m.providerName})
                  </option>
                ))
              )}
            </select>
          )}
        </div>

        {isGenerating && onStop ? (
          <button
            type="button"
            className="winx-btn winx-btn-secondary winx-btn-sm"
            onClick={onStop}
            aria-label="Stop generation"
          >
            <Square size={13} />
            <span>Stop</span>
          </button>
        ) : (
          <button
            type="submit"
            className="winx-btn winx-btn-primary winx-btn-sm"
            disabled={!canSend}
            aria-label="Send message"
          >
            <ArrowUp size={15} />
            <span className="d-none d-sm-inline">Send</span>
          </button>
        )}
      </div>
    </form>
  );
}
