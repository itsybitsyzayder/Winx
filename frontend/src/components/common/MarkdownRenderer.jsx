import { Fragment, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { isSafeUrl } from '../../utils/markdownShortcuts.js';

// Secure, zero-HTML-injection Markdown renderer.
// Parses Markdown into pure React elements without dangerouslySetInnerHTML,
// so raw HTML tags and script payloads are always escaped as harmless text.

function CodeBlock({ language, code }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div
      className="my-2 rounded border overflow-hidden"
      style={{
        borderColor: 'var(--border-subtle)',
        backgroundColor: 'var(--bg-secondary)',
      }}
    >
      <div
        className="d-flex align-items-center justify-content-between px-3 py-1 border-bottom"
        style={{ borderColor: 'var(--border-subtle)', fontSize: '0.75rem' }}
      >
        <span className="winx-text-muted text-lowercase">{language || 'code'}</span>
        <button
          type="button"
          className="winx-btn winx-btn-ghost winx-btn-sm py-0 px-1"
          onClick={handleCopy}
          aria-label="Copy code block"
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}
          <span className="ms-1">{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="m-0 p-3 overflow-auto" style={{ fontSize: '0.85rem', lineHeight: 1.55 }}>
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderInline(text, keyPrefix = 'in') {
  if (!text) return null;
  const nodes = [];
  // Order matters: inline code, links, bold+italic, bold, strikethrough, italic
  const pattern =
    /(`[^`\n]+`)|(\[([^\]]+)\]\(([^)\s]+)\))|(\*\*\*([^*\n]+)\*\*\*)|(\*\*([^*\n]+)\*\*)|(~~([^~\n]+)~~)|(\*([^*\n]+)\*)/g;

  let lastIndex = 0;
  let match;
  let idx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const k = `${keyPrefix}-${idx++}`;
    if (match[1]) {
      nodes.push(
        <code
          key={k}
          className="px-1 rounded"
          style={{
            backgroundColor: 'var(--bg-secondary)',
            fontSize: '0.88em',
          }}
        >
          {match[1].slice(1, -1)}
        </code>,
      );
    } else if (match[2]) {
      const label = match[3];
      const href = match[4];
      if (isSafeUrl(href)) {
        nodes.push(
          <a
            key={k}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'var(--accent-primary)', textDecoration: 'underline' }}
          >
            {renderInline(label, `${k}-l`)}
          </a>,
        );
      } else {
        // Unsafe URL scheme (e.g. javascript:, data:) rendered strictly as plain text
        nodes.push(`${label} (${href})`);
      }
    } else if (match[5]) {
      nodes.push(
        <strong key={k}>
          <em>{match[6]}</em>
        </strong>,
      );
    } else if (match[7]) {
      nodes.push(<strong key={k}>{renderInline(match[8], `${k}-b`)}</strong>);
    } else if (match[9]) {
      nodes.push(<del key={k}>{renderInline(match[10], `${k}-s`)}</del>);
    } else if (match[11]) {
      nodes.push(<em key={k}>{renderInline(match[12], `${k}-i`)}</em>);
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes.length === 1 ? nodes[0] : nodes;
}

function isTableSeparator(line) {
  return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
}

function splitTableRow(line) {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function renderBlocks(markdown) {
  const lines = String(markdown || '').replace(/\r\n/g, '\n').split('\n');
  const elements = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Skip blank lines
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // 1. Fenced code block
    const fenceMatch = line.match(/^```([a-zA-Z0-9_-]*)\s*$/);
    if (fenceMatch) {
      const lang = fenceMatch[1] || '';
      const codeLines = [];
      i += 1;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1; // consume closing ```
      elements.push(<CodeBlock key={`cb-${i}`} language={lang} code={codeLines.join('\n')} />);
      continue;
    }

    // 2. Horizontal rule
    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      elements.push(<hr key={`hr-${i}`} className="my-3" style={{ borderColor: 'var(--border-subtle)' }} />);
      i += 1;
      continue;
    }

    // 3. Headings (# to ######)
    const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = renderInline(headingMatch[2].trim(), `h-${i}`);
      const sizes = ['1.35rem', '1.18rem', '1.05rem', '0.98rem', '0.92rem', '0.88rem'];
      elements.push(
        <div
          key={`h-${i}`}
          role="heading"
          aria-level={level}
          className="fw-semibold mt-3 mb-2"
          style={{ fontSize: sizes[level - 1], lineHeight: 1.35 }}
        >
          {content}
        </div>,
      );
      i += 1;
      continue;
    }

    // 4. Blockquote (supports nested > >)
    if (/^\s*>/.test(line)) {
      const quoteLines = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i += 1;
      }
      elements.push(
        <blockquote
          key={`bq-${i}`}
          className="my-2 ps-3 py-1"
          style={{
            borderLeft: '3px solid var(--border-strong, var(--border-subtle))',
            color: 'var(--text-secondary)',
          }}
        >
          {renderBlocks(quoteLines.join('\n'))}
        </blockquote>,
      );
      continue;
    }

    // 5. Markdown table
    if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(line);
      i += 2;
      const bodyRows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        bodyRows.push(splitTableRow(lines[i]));
        i += 1;
      }
      elements.push(
        <div key={`tbl-${i}`} className="winx-table-wrap my-2">
          <table className="winx-table">
            <thead>
              <tr>
                {headers.map((h, hIdx) => (
                  <th key={hIdx}>{renderInline(h, `th-${i}-${hIdx}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {bodyRows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {headers.map((_, cIdx) => (
                    <td key={cIdx}>{renderInline(row[cIdx] || '', `td-${i}-${rIdx}-${cIdx}`)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // 6. Unordered list (supports basic indentation nesting)
    if (/^\s*[-*]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        const m = lines[i].match(/^(\s*)[-*]\s+(.*)$/);
        const indent = Math.floor((m[1]?.length || 0) / 2);
        items.push({ indent, text: m[2] });
        i += 1;
      }
      elements.push(
        <ul key={`ul-${i}`} className="my-2 ps-4">
          {items.map((item, idx) => (
            <li key={idx} style={item.indent > 0 ? { marginLeft: `${item.indent * 1.1}rem` } : undefined}>
              {renderInline(item.text, `uli-${i}-${idx}`)}
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    // 7. Ordered list (supports basic indentation nesting)
    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const m = lines[i].match(/^(\s*)\d+\.\s+(.*)$/);
        const indent = Math.floor((m[1]?.length || 0) / 2);
        items.push({ indent, text: m[2] });
        i += 1;
      }
      elements.push(
        <ol key={`ol-${i}`} className="my-2 ps-4">
          {items.map((item, idx) => (
            <li key={idx} style={item.indent > 0 ? { marginLeft: `${item.indent * 1.1}rem` } : undefined}>
              {renderInline(item.text, `oli-${i}-${idx}`)}
            </li>
          ))}
        </ol>,
      );
      continue;
    }

    // 8. Paragraph (collect contiguous plain lines)
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^```/.test(lines[i]) &&
      !/^(#{1,6})\s+/.test(lines[i]) &&
      !/^\s*>/.test(lines[i]) &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) &&
      !/^\s*([-*_])\1{2,}\s*$/.test(lines[i])
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }
    elements.push(
      <p key={`p-${i}`} className="mb-2" style={{ whiteSpace: 'pre-wrap' }}>
        {paraLines.map((pl, pIdx) => (
          <Fragment key={pIdx}>
            {pIdx > 0 && <br />}
            {renderInline(pl, `pl-${i}-${pIdx}`)}
          </Fragment>
        ))}
      </p>,
    );
  }

  return elements;
}

export default function MarkdownRenderer({ content = '' }) {
  if (!content) return null;
  return <div className="winx-markdown-body">{renderBlocks(content)}</div>;
}
