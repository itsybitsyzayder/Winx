// Paragraph-, heading-, and sentence-aware text chunking + content hashing (Phase 7).
// Uses a conservative ~3.5 chars/token approximation when an exact tokenizer is unavailable.
import crypto from 'node:crypto';

export const DEFAULT_CHUNK_MAX_TOKENS = 420;
export const DEFAULT_CHUNK_OVERLAP_TOKENS = 60;
const CHARS_PER_TOKEN = 3.5;

export function estimateChunkTokens(text) {
  if (!text) return 0;
  return Math.ceil(text.length / CHARS_PER_TOKEN);
}

export function computeContentHash(text) {
  const normalized = typeof text === 'string' ? text.replace(/\r\n/g, '\n').trim() : '';
  return crypto.createHash('sha256').update(normalized, 'utf8').digest('hex');
}

function splitLongParagraphIntoSentences(paragraph, maxTokens) {
  const sentences = paragraph
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"“‘([])/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (sentences.length <= 1) {
    // Fallback: split very long unbroken block on word boundaries without losing text.
    const maxChars = Math.max(200, Math.floor(maxTokens * CHARS_PER_TOKEN));
    const words = paragraph.split(/\s+/);
    const pieces = [];
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (candidate.length > maxChars && current) {
        pieces.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) pieces.push(current);
    return pieces;
  }

  const pieces = [];
  let current = '';
  for (const sentence of sentences) {
    if (estimateChunkTokens(sentence) > maxTokens) {
      if (current) {
        pieces.push(current);
        current = '';
      }
      pieces.push(...splitLongParagraphIntoSentences(sentence, maxTokens));
      continue;
    }
    const candidate = current ? `${current} ${sentence}` : sentence;
    if (estimateChunkTokens(candidate) > maxTokens && current) {
      pieces.push(current);
      current = sentence;
    } else {
      current = candidate;
    }
  }
  if (current) pieces.push(current);
  return pieces;
}

function buildOverlapTail(text, overlapTokens) {
  if (!overlapTokens || overlapTokens <= 0 || !text) return '';
  const maxOverlapChars = Math.floor(overlapTokens * CHARS_PER_TOKEN);
  if (text.length <= maxOverlapChars) return text;

  const tail = text.slice(-maxOverlapChars);
  const firstSpace = tail.indexOf(' ');
  return firstSpace > 0 ? tail.slice(firstSpace + 1).trim() : tail.trim();
}

export function chunkText({
  text,
  maxTokens = DEFAULT_CHUNK_MAX_TOKENS,
  overlapTokens = DEFAULT_CHUNK_OVERLAP_TOKENS,
  sourceMetadata = {},
}) {
  if (typeof text !== 'string') return [];
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const safeOverlap = Math.min(Math.max(0, overlapTokens), Math.floor(maxTokens * 0.4));

  // Split into paragraphs while tracking Markdown headings (# Heading) as section context.
  const rawBlocks = normalized
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  const units = [];
  let currentHeading = null;

  for (const block of rawBlocks) {
    const headingMatch = block.match(/^(#{1,6})\s+(.+)$/m);
    if (headingMatch && block.split('\n').length === 1) {
      currentHeading = headingMatch[2].trim();
      units.push({ text: block, heading: currentHeading, isHeading: true });
      continue;
    }

    if (estimateChunkTokens(block) > maxTokens) {
      const subParts = splitLongParagraphIntoSentences(block, maxTokens);
      for (const part of subParts) {
        units.push({ text: part, heading: currentHeading, isHeading: false });
      }
    } else {
      units.push({ text: block, heading: currentHeading, isHeading: false });
    }
  }

  const chunks = [];
  let currentParts = [];
  let currentHeadingForChunk = null;

  const flushChunk = () => {
    const content = currentParts.join('\n\n').trim();
    if (!content) return;
    chunks.push({
      chunkIndex: chunks.length,
      content,
      tokenCount: estimateChunkTokens(content),
      metadata: {
        ...sourceMetadata,
        heading: currentHeadingForChunk,
      },
    });
  };

  for (const unit of units) {
    // Start a fresh chunk at a new top-level heading when the current chunk already has content.
    if (unit.isHeading && currentParts.length > 0) {
      flushChunk();
      currentParts = [unit.text];
      currentHeadingForChunk = unit.heading;
      continue;
    }

    const candidateText = [...currentParts, unit.text].join('\n\n');
    if (estimateChunkTokens(candidateText) > maxTokens && currentParts.length > 0) {
      const prevContent = currentParts.join('\n\n');
      flushChunk();
      const overlap = buildOverlapTail(prevContent, safeOverlap);
      currentParts = overlap ? [overlap, unit.text] : [unit.text];
      currentHeadingForChunk = unit.heading ?? currentHeadingForChunk;
    } else {
      currentParts.push(unit.text);
      if (unit.heading && !currentHeadingForChunk) {
        currentHeadingForChunk = unit.heading;
      }
    }
  }

  flushChunk();
  return chunks;
}
