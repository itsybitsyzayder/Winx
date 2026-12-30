// Clean, owner-verified export formatting for conversations, chapters, and documents (Phase 11).
// Supported formats: Markdown (.md) and Plain Text (.txt).
// Never includes internal database UUIDs or system metadata in ordinary exports.

export const SUPPORTED_EXPORT_FORMATS = ['md', 'txt'];

export function sanitizeExportFilename(rawTitle, extension = 'md') {
  const safeExt = SUPPORTED_EXPORT_FORMATS.includes(extension) ? extension : 'md';
  const base = String(rawTitle || 'winx-export')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s-_]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .toLowerCase()
    .slice(0, 72);

  return `${base || 'winx-export'}.${safeExt}`;
}

export function markdownToPlainText(markdown = '') {
  if (typeof markdown !== 'string') return '';
  return markdown
    // Preserve code block body while removing fences
    .replace(/```[a-zA-Z0-9_-]*\n([\s\S]*?)```/g, '$1')
    // Inline code
    .replace(/`([^`]+)`/g, '$1')
    // Links: [text](url) -> text (url)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '$1 ($2)')
    // Headings
    .replace(/^#{1,6}\s+/gm, '')
    // Blockquotes
    .replace(/^>+\s?/gm, '')
    // Bold / italic / strikethrough
    .replace(/\*\*\*([^*]+)\*\*\*/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    // Horizontal rules
    .replace(/^[-*_]{3,}\s*$/gm, '---')
    .replace(/\r\n/g, '\n')
    .trim();
}

export function formatConversationExport({ conversation, messages = [], format = 'md' }) {
  const fmt = SUPPORTED_EXPORT_FORMATS.includes(format) ? format : 'md';
  const title = conversation?.title || 'Conversation';
  const completedMessages = messages.filter((m) => m.status !== 'failed');

  if (fmt === 'txt') {
    const lines = [title, '='.repeat(Math.min(title.length, 60)), ''];
    for (const msg of completedMessages) {
      const speaker = msg.role === 'user' ? 'You' : 'Winx';
      lines.push(`${speaker}:`);
      lines.push(markdownToPlainText(msg.content || ''));
      lines.push('');
    }
    return {
      filename: sanitizeExportFilename(title, 'txt'),
      mimeType: 'text/plain; charset=utf-8',
      content: lines.join('\n').trim() + '\n',
    };
  }

  const lines = [`# ${title}`, ''];
  for (const msg of completedMessages) {
    const speaker = msg.role === 'user' ? '## You' : '## Winx';
    lines.push(speaker);
    lines.push('');
    lines.push((msg.content || '').trim());
    lines.push('');
  }

  return {
    filename: sanitizeExportFilename(title, 'md'),
    mimeType: 'text/markdown; charset=utf-8',
    content: lines.join('\n').trim() + '\n',
  };
}

export function formatContentExport({ title = 'Document', content = '', subtitle = '', format = 'md' }) {
  const fmt = SUPPORTED_EXPORT_FORMATS.includes(format) ? format : 'md';
  const cleanTitle = String(title || 'Document').trim();

  if (fmt === 'txt') {
    const header = [cleanTitle];
    if (subtitle) header.push(subtitle);
    header.push('='.repeat(Math.min(cleanTitle.length, 60)), '');
    return {
      filename: sanitizeExportFilename(cleanTitle, 'txt'),
      mimeType: 'text/plain; charset=utf-8',
      content: `${header.join('\n')}${markdownToPlainText(content)}\n`,
    };
  }

  const header = [`# ${cleanTitle}`];
  if (subtitle) header.push(`*${subtitle}*`);
  header.push('');
  return {
    filename: sanitizeExportFilename(cleanTitle, 'md'),
    mimeType: 'text/markdown; charset=utf-8',
    content: `${header.join('\n')}\n${String(content || '').trim()}\n`,
  };
}
