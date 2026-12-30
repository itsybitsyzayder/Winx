import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Paperclip, X } from 'lucide-react';
import { useApp } from '../../contexts/AppContext.jsx';

export default function ChatComposer({
  onSend,
  placeholder = 'Write a message…',
  disabled = false,
  showModelSelector = true,
  initialValue = '',
}) {
  const { models, settings, updateSettings, showToast } = useApp();
  const [text, setText] = useState(initialValue);
  const [attachments, setAttachments] = useState([]);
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

  const handleSubmit = (e) => {
    if (e) e.preventDefault();
    if (disabled) return;
    if (!text.trim() && attachments.length === 0) return;

    onSend(text, attachments);
    setText('');
    setAttachments([]);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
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
    showToast(`Attached ${files.length} file(s) locally. Cloud upload arrives in a later phase.`);
    e.target.value = '';
  };

  const removeAttachment = (id) => {
    setAttachments((prev) => prev.filter((item) => item.id !== id));
  };

  const canSend = !disabled && (text.trim().length > 0 || attachments.length > 0);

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

      <textarea
        ref={textareaRef}
        className="winx-composer-textarea"
        rows={1}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        disabled={disabled}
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
            title="Attach file (local preview)"
          >
            <Paperclip size={14} />
            <span>Attach</span>
          </button>

          {showModelSelector && (
            <select
              aria-label="Select model in composer"
              className="winx-select winx-select-inline"
              value={settings.selectedModel}
              onChange={(e) => updateSettings({ selectedModel: e.target.value })}
            >
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <button
          type="submit"
          className="winx-btn winx-btn-primary winx-btn-sm"
          disabled={!canSend}
          aria-label="Send message"
        >
          <ArrowUp size={15} />
          <span className="d-none d-sm-inline">Send</span>
        </button>
      </div>
    </form>
  );
}
