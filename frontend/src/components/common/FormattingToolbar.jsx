import {
  Bold,
  Code,
  Code2,
  Heading2,
  Italic,
  Link2,
  List,
  ListOrdered,
  Quote,
  Strikethrough,
} from 'lucide-react';
import { applyFormattingAction } from '../../utils/markdownShortcuts.js';

const ACTIONS = [
  { id: 'bold', label: 'Bold (Ctrl+B)', icon: Bold },
  { id: 'italic', label: 'Italic (Ctrl+I)', icon: Italic },
  { id: 'strike', label: 'Strikethrough (Ctrl+Shift+X)', icon: Strikethrough },
  { id: 'heading', label: 'Heading', icon: Heading2 },
  { id: 'quote', label: 'Blockquote', icon: Quote },
  { id: 'ul', label: 'Bullet list', icon: List },
  { id: 'ol', label: 'Numbered list', icon: ListOrdered },
  { id: 'code', label: 'Inline code', icon: Code },
  { id: 'codeblock', label: 'Code block', icon: Code2 },
  { id: 'link', label: 'Link (Ctrl+K)', icon: Link2 },
];

export default function FormattingToolbar({ textareaRef, value, onChange, disabled = false }) {
  const handleAction = (actionId) => {
    const el = textareaRef?.current;
    if (!el || disabled) return;
    const res = applyFormattingAction(actionId, el, value);
    if (!res) return;
    onChange(res.nextValue);
    window.requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(res.selectionStart, res.selectionEnd);
      }
    });
  };

  return (
    <div
      className="d-flex align-items-center gap-1 flex-wrap"
      role="toolbar"
      aria-label="Text formatting"
    >
      {ACTIONS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          className="winx-icon-btn winx-icon-btn-sm"
          disabled={disabled}
          onClick={() => handleAction(id)}
          title={label}
          aria-label={label}
        >
          <Icon size={13} />
        </button>
      ))}
    </div>
  );
}
