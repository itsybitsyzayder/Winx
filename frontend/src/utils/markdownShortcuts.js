// ChatGPT-style Markdown formatting shortcuts & URL security validation (Phase 11).
// Canonical content format is plain Markdown text — formatting never silently corrupts
// incomplete delimiters while typing.

export function isSafeUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'mailto:';
  } catch {
    return false;
  }
}

export function applyWrapFormat(textarea, value, prefix, suffix = prefix, placeholder = 'text') {
  if (!textarea) return { nextValue: value, selectionStart: 0, selectionEnd: 0 };
  const start = textarea.selectionStart ?? value.length;
  const end = textarea.selectionEnd ?? value.length;
  const selected = value.slice(start, end);
  const inner = selected || placeholder;
  const nextValue = `${value.slice(0, start)}${prefix}${inner}${suffix}${value.slice(end)}`;
  const nextStart = start + prefix.length;
  const nextEnd = nextStart + inner.length;
  return { nextValue, selectionStart: nextStart, selectionEnd: nextEnd };
}

export function applyLinePrefix(textarea, value, prefix) {
  if (!textarea) return { nextValue: value, selectionStart: 0, selectionEnd: 0 };
  const start = textarea.selectionStart ?? value.length;
  const end = textarea.selectionEnd ?? value.length;
  const lineStart = value.lastIndexOf('\n', start - 1) + 1;
  const lineEndIdx = value.indexOf('\n', end);
  const lineEnd = lineEndIdx === -1 ? value.length : lineEndIdx;
  const block = value.slice(lineStart, lineEnd);
  const lines = block.split('\n');
  const updatedBlock = lines
    .map((line, idx) => {
      if (prefix === '1. ') return `${idx + 1}. ${line}`;
      return `${prefix}${line}`;
    })
    .join('\n');

  const nextValue = `${value.slice(0, lineStart)}${updatedBlock}${value.slice(lineEnd)}`;
  const delta = updatedBlock.length - block.length;
  return {
    nextValue,
    selectionStart: start + (prefix === '1. ' ? 3 : prefix.length),
    selectionEnd: end + delta,
  };
}

export function applyFormattingAction(action, textarea, value) {
  switch (action) {
    case 'bold':
      return applyWrapFormat(textarea, value, '**', '**', 'bold text');
    case 'italic':
      return applyWrapFormat(textarea, value, '*', '*', 'italic text');
    case 'strike':
      return applyWrapFormat(textarea, value, '~~', '~~', 'strikethrough');
    case 'code':
      return applyWrapFormat(textarea, value, '`', '`', 'code');
    case 'codeblock':
      return applyWrapFormat(textarea, value, '\n```\n', '\n```\n', 'code');
    case 'link':
      return applyWrapFormat(textarea, value, '[', '](https://)', 'link text');
    case 'heading':
      return applyLinePrefix(textarea, value, '## ');
    case 'quote':
      return applyLinePrefix(textarea, value, '> ');
    case 'ul':
      return applyLinePrefix(textarea, value, '- ');
    case 'ol':
      return applyLinePrefix(textarea, value, '1. ');
    default:
      return null;
  }
}

export function handleMarkdownShortcutKeyDown(e, { value, onChange, textareaRef }) {
  const isMod = e.ctrlKey || e.metaKey;
  if (!isMod) return false;

  const key = e.key.toLowerCase();
  let action = null;
  if (key === 'b' && !e.shiftKey) action = 'bold';
  else if (key === 'i' && !e.shiftKey) action = 'italic';
  else if (key === 'x' && e.shiftKey) action = 'strike';
  else if (key === 'k' && !e.shiftKey) action = 'link';

  if (!action) return false;

  const textarea = textareaRef?.current;
  if (!textarea) return false;

  e.preventDefault();
  const res = applyFormattingAction(action, textarea, value);
  if (!res) return false;

  onChange(res.nextValue);
  window.requestAnimationFrame(() => {
    if (textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.setSelectionRange(res.selectionStart, res.selectionEnd);
    }
  });
  return true;
}
