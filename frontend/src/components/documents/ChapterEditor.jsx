import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Download, Eye, History, Sparkles } from 'lucide-react';
import {
  createChapterVersionApi,
  exportChapterApi,
  getChapterApi,
  listChapterVersionsApi,
  restoreChapterVersionApi,
  runWritingToolApi,
  updateChapterApi,
} from '../../services/api.js';
import FormattingToolbar from '../common/FormattingToolbar.jsx';
import MarkdownRenderer from '../common/MarkdownRenderer.jsx';
import Modal from '../common/Modal.jsx';
import { handleMarkdownShortcutKeyDown } from '../../utils/markdownShortcuts.js';

const WRITING_TOOL_OPTIONS = [
  { id: 'rewrite', label: 'Rewrite' },
  { id: 'expand', label: 'Expand' },
  { id: 'shorten', label: 'Shorten' },
  { id: 'proofread', label: 'Proofread' },
  { id: 'fix_grammar', label: 'Fix grammar' },
  { id: 'improve_clarity', label: 'Improve clarity' },
  { id: 'adjust_tone', label: 'Adjust tone' },
  { id: 'make_natural', label: 'Make more natural' },
  { id: 'make_formal', label: 'Make more formal' },
  { id: 'make_casual', label: 'Make more casual' },
  { id: 'summarize', label: 'Summarize' },
  { id: 'brainstorm', label: 'Brainstorm' },
  { id: 'outline', label: 'Generate outline' },
  { id: 'critique', label: 'Critique writing' },
  { id: 'continue_writing', label: 'Continue writing' },
  { id: 'improve_dialogue', label: 'Improve dialogue' },
  { id: 'improve_description', label: 'Improve descriptions' },
  { id: 'develop_scene', label: 'Develop scene' },
  { id: 'suggest_alternatives', label: 'Suggest alternatives' },
];

function computeStats(text) {
  const raw = text || '';
  const trimmed = raw.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const chars = raw.length;
  const paragraphs = trimmed ? trimmed.split(/\n\s*\n/).filter((p) => p.trim()).length : 0;
  const readingMinutes = words > 0 ? Math.max(1, Math.ceil(words / 200)) : 0;
  return { words, chars, paragraphs, readingMinutes };
}

export default function ChapterEditor({ chapterId, projectId = null, onBack, onSaved }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [title, setTitle] = useState('');
  const [chapterNumber, setChapterNumber] = useState(1);
  const [status, setStatus] = useState('draft');
  const [content, setContent] = useState('');
  const [savedSnapshot, setSavedSnapshot] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveState, setSaveState] = useState('idle'); // idle | saving | saved | error
  const [previewMode, setPreviewMode] = useState(false);

  // Selected-text AI writing tools state
  const [selectedTool, setSelectedTool] = useState('rewrite');
  const [toolBusy, setToolBusy] = useState(false);
  const [toolProposal, setToolProposal] = useState(null); // { selectionStart, selectionEnd, originalText, resultText, operation }

  // Version history modal state
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [versions, setVersions] = useState([]);
  const [versionsLoading, setVersionsLoading] = useState(false);

  const textareaRef = useRef(null);
  const saveSeqRef = useRef(0);

  useEffect(() => {
    let ignore = false;
    setLoading(true);
    setError('');
    setSaveState('idle');
    setToolProposal(null);

    getChapterApi(chapterId)
      .then((res) => {
        if (ignore) return;
        const ch = res.chapter;
        setTitle(ch.title || '');
        setChapterNumber(ch.chapter_number ?? 1);
        setStatus(ch.status || 'draft');
        setContent(ch.content ?? '');
        setSavedSnapshot({
          title: ch.title || '',
          chapterNumber: ch.chapter_number ?? 1,
          status: ch.status || 'draft',
          content: ch.content ?? '',
        });
      })
      .catch((err) => {
        if (!ignore) setError(err?.message || 'Unable to load chapter.');
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });

    return () => {
      ignore = true;
    };
  }, [chapterId]);

  const isDirty = useMemo(() => {
    if (!savedSnapshot) return false;
    return (
      title !== savedSnapshot.title ||
      Number(chapterNumber) !== Number(savedSnapshot.chapterNumber) ||
      status !== savedSnapshot.status ||
      content !== savedSnapshot.content
    );
  }, [title, chapterNumber, status, content, savedSnapshot]);

  const stats = useMemo(() => computeStats(content), [content]);

  // Warn before closing tab if unsaved changes exist
  useEffect(() => {
    if (!isDirty) return undefined;
    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  const performSave = useCallback(
    async ({ silent = false } = {}) => {
      if (!title.trim()) return false;
      const parsedNum = Number.parseInt(String(chapterNumber), 10);
      if (Number.isNaN(parsedNum) || parsedNum < 0) {
        if (!silent) setError('Chapter number must be a non-negative integer.');
        return false;
      }

      const seq = ++saveSeqRef.current;
      const payloadSnap = {
        title: title.trim(),
        chapterNumber: parsedNum,
        status,
        content,
      };

      setSaving(true);
      setSaveState('saving');
      setError('');
      try {
        const { chapter } = await updateChapterApi(chapterId, payloadSnap);
        // Guard against stale responses overwriting newer edits
        if (seq === saveSeqRef.current) {
          setSavedSnapshot({
            title: chapter.title,
            chapterNumber: chapter.chapter_number,
            status: chapter.status,
            content: chapter.content ?? '',
          });
          setSaveState('saved');
          if (onSaved) onSaved(chapter);
        }
        return true;
      } catch (err) {
        if (seq === saveSeqRef.current) {
          setSaveState('error');
          setError(err?.message || 'Failed to save chapter. Your unsaved changes are preserved.');
        }
        return false;
      } finally {
        if (seq === saveSeqRef.current) {
          setSaving(false);
        }
      }
    },
    [chapterId, title, chapterNumber, status, content, onSaved],
  );

  // Debounced autosave (2.5s after typing stops; never overlaps in-flight requests)
  useEffect(() => {
    if (loading || !isDirty || saving || !title.trim()) return undefined;
    const timer = window.setTimeout(() => {
      performSave({ silent: true });
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [loading, isDirty, saving, title, performSave]);

  const handleManualSave = (e) => {
    if (e) e.preventDefault();
    if (!saving) performSave({ silent: false });
  };

  const handleBack = () => {
    if (isDirty) {
      const confirmed = window.confirm(
        'You have unsaved changes in this chapter. Leave without saving?',
      );
      if (!confirmed) return;
    }
    onBack();
  };

  // Selected-text AI writing tool execution (never overwrites original until accepted)
  const handleRunWritingTool = async () => {
    const el = textareaRef.current;
    if (!el || toolBusy) return;
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    const selectedText = content.slice(start, end);
    if (!selectedText.trim()) {
      setError('Highlight a passage in the chapter first to apply a writing tool.');
      return;
    }

    setToolBusy(true);
    setError('');
    try {
      const surrounding = content.slice(Math.max(0, start - 400), Math.min(content.length, end + 400));
      const res = await runWritingToolApi({
        operation: selectedTool,
        selectedText,
        surroundingContext: surrounding,
        projectId,
      });
      setToolProposal({
        selectionStart: start,
        selectionEnd: end,
        operation: res.operation,
        originalText: selectedText,
        resultText: res.resultText,
      });
    } catch (err) {
      setError(err?.message || 'Writing tool request failed.');
    } finally {
      setToolBusy(false);
    }
  };

  const handleAcceptProposal = (mode = 'replace') => {
    if (!toolProposal) return;
    const { selectionStart, selectionEnd, resultText } = toolProposal;
    if (mode === 'insert') {
      setContent(
        `${content.slice(0, selectionEnd)}\n\n${resultText}${content.slice(selectionEnd)}`,
      );
    } else {
      setContent(`${content.slice(0, selectionStart)}${resultText}${content.slice(selectionEnd)}`);
    }
    setToolProposal(null);
  };

  const openVersionsModal = async () => {
    setVersionsOpen(true);
    setVersionsLoading(true);
    try {
      const res = await listChapterVersionsApi(chapterId);
      setVersions(res.versions ?? []);
    } catch {
      setVersions([]);
    } finally {
      setVersionsLoading(false);
    }
  };

  const handleSaveSnapshot = async () => {
    try {
      await performSave({ silent: true });
      await createChapterVersionApi(chapterId, 'Manual snapshot');
      const res = await listChapterVersionsApi(chapterId);
      setVersions(res.versions ?? []);
    } catch (err) {
      setError(err?.message || 'Unable to save version snapshot.');
    }
  };

  const handleRestoreVersion = async (versionId) => {
    try {
      const { chapter } = await restoreChapterVersionApi(chapterId, versionId);
      setTitle(chapter.title || '');
      setContent(chapter.content || '');
      setSavedSnapshot({
        title: chapter.title || '',
        chapterNumber: chapter.chapter_number ?? chapterNumber,
        status: chapter.status || status,
        content: chapter.content || '',
      });
      setSaveState('saved');
      setVersionsOpen(false);
      if (onSaved) onSaved(chapter);
    } catch (err) {
      setError(err?.message || 'Unable to restore version.');
    }
  };

  if (loading) {
    return <div className="winx-typing-line py-4">Loading chapter…</div>;
  }

  return (
    <form onSubmit={handleManualSave} className="d-flex flex-column gap-3">
      <div
        className="d-flex flex-wrap align-items-center justify-content-between gap-2 pb-2 border-bottom"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <button type="button" className="winx-btn winx-btn-ghost winx-btn-sm" onClick={handleBack}>
          <ArrowLeft size={14} />
          All Chapters
        </button>

        <div className="d-flex align-items-center gap-2 flex-wrap">
          <span className="winx-list-meta winx-tabular-nums">
            {stats.words.toLocaleString()} words · {stats.chars.toLocaleString()} chars ·{' '}
            {stats.paragraphs} ¶ · ~{stats.readingMinutes} min read
          </span>
          <span className="winx-meta-dot">·</span>
          <span className="winx-list-meta">
            {saveState === 'saving'
              ? 'Saving…'
              : saveState === 'error'
                ? 'Save failed'
                : isDirty
                  ? 'Unsaved changes'
                  : saveState === 'saved'
                    ? 'Saved'
                    : 'Up to date'}
          </span>

          <button
            type="button"
            className="winx-btn winx-btn-ghost winx-btn-sm"
            onClick={openVersionsModal}
            title="Version history"
          >
            <History size={14} />
            Versions
          </button>

          <button
            type="button"
            className="winx-btn winx-btn-ghost winx-btn-sm"
            onClick={() => exportChapterApi(chapterId, 'md').catch((e) => setError(e.message))}
            title="Export chapter as Markdown"
          >
            <Download size={14} />
            .md
          </button>
          <button
            type="button"
            className="winx-btn winx-btn-ghost winx-btn-sm"
            onClick={() => exportChapterApi(chapterId, 'txt').catch((e) => setError(e.message))}
            title="Export chapter as plain text"
          >
            .txt
          </button>

          <button
            type="submit"
            className="winx-btn winx-btn-primary winx-btn-sm"
            disabled={saving || !title.trim() || !isDirty}
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>

      {error && (
        <div className="winx-field-error" role="alert">
          {error}
        </div>
      )}

      <div className="row g-3">
        <div className="col-md-7">
          <label htmlFor="chapter-title-input" className="winx-label">
            Chapter title
          </label>
          <input
            id="chapter-title-input"
            type="text"
            className="winx-input"
            value={title}
            maxLength={200}
            disabled={saving}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>

        <div className="col-6 col-md-2">
          <label htmlFor="chapter-num-input" className="winx-label">
            Number
          </label>
          <input
            id="chapter-num-input"
            type="number"
            min={0}
            className="winx-input"
            value={chapterNumber}
            disabled={saving}
            onChange={(e) => setChapterNumber(e.target.value)}
          />
        </div>

        <div className="col-6 col-md-3">
          <label htmlFor="chapter-status-select" className="winx-label">
            Status
          </label>
          <select
            id="chapter-status-select"
            className="winx-select"
            value={status}
            disabled={saving}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="draft">Draft</option>
            <option value="revised">Revised</option>
            <option value="final">Final</option>
          </select>
        </div>
      </div>

      {/* Compact formatting + AI writing tools bar */}
      <div
        className="d-flex flex-wrap align-items-center justify-content-between gap-2 py-2 border-top border-bottom"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <FormattingToolbar
          textareaRef={textareaRef}
          value={content}
          onChange={setContent}
          disabled={previewMode}
        />

        <div className="d-flex align-items-center gap-2 flex-wrap">
          <select
            aria-label="Select writing tool"
            className="winx-select winx-select-inline"
            value={selectedTool}
            disabled={toolBusy || previewMode}
            onChange={(e) => setSelectedTool(e.target.value)}
          >
            {WRITING_TOOL_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="winx-btn winx-btn-secondary winx-btn-sm"
            disabled={toolBusy || previewMode}
            onClick={handleRunWritingTool}
            title="Highlight text in the editor, then apply the selected AI writing tool"
          >
            <Sparkles size={13} />
            {toolBusy ? 'Working…' : 'Apply to Selection'}
          </button>

          <button
            type="button"
            className={`winx-btn winx-btn-ghost winx-btn-sm ${previewMode ? 'is-active' : ''}`}
            onClick={() => setPreviewMode((p) => !p)}
          >
            <Eye size={13} />
            {previewMode ? 'Edit' : 'Preview'}
          </button>
        </div>
      </div>

      {/* Non-destructive AI writing suggestion panel */}
      {toolProposal && (
        <div className="winx-notice" role="region" aria-label="Writing tool suggestion">
          <div className="d-flex align-items-center justify-content-between mb-2">
            <strong className="small text-capitalize">
              Suggestion ({toolProposal.operation.replace(/_/g, ' ')})
            </strong>
            <div className="d-flex align-items-center gap-2">
              <button
                type="button"
                className="winx-btn winx-btn-primary winx-btn-sm"
                onClick={() => handleAcceptProposal('replace')}
              >
                Replace Selection
              </button>
              <button
                type="button"
                className="winx-btn winx-btn-secondary winx-btn-sm"
                onClick={() => handleAcceptProposal('insert')}
              >
                Insert Below
              </button>
              <button
                type="button"
                className="winx-btn winx-btn-ghost winx-btn-sm"
                onClick={() => setToolProposal(null)}
              >
                Reject
              </button>
            </div>
          </div>
          <div className="winx-prose-block">
            <MarkdownRenderer content={toolProposal.resultText} />
          </div>
        </div>
      )}

      <div>
        {previewMode ? (
          <div className="winx-prose-block p-3" style={{ minHeight: '320px' }}>
            <MarkdownRenderer content={content} />
          </div>
        ) : (
          <textarea
            ref={textareaRef}
            id="chapter-content-textarea"
            className="winx-textarea"
            rows={18}
            value={content}
            placeholder="Begin writing your chapter here… (Markdown supported; autosaves automatically)"
            onChange={(e) => setContent(e.target.value)}
            onKeyDown={(e) =>
              handleMarkdownShortcutKeyDown(e, { value: content, onChange: setContent, textareaRef })
            }
            style={{ lineHeight: 1.75, fontSize: '0.96rem' }}
          />
        )}
      </div>

      {/* Version History Modal */}
      <Modal
        isOpen={versionsOpen}
        title="Chapter Version History"
        onClose={() => setVersionsOpen(false)}
        footer={
          <>
            <button type="button" className="winx-btn winx-btn-secondary" onClick={handleSaveSnapshot}>
              Save Snapshot Now
            </button>
            <button type="button" className="winx-btn winx-btn-primary" onClick={() => setVersionsOpen(false)}>
              Close
            </button>
          </>
        }
      >
        <p className="winx-text-secondary small mb-3">
          Restoring an earlier version automatically saves a snapshot of your current chapter first.
        </p>
        {versionsLoading ? (
          <div className="winx-typing-line">Loading versions…</div>
        ) : versions.length === 0 ? (
          <p className="winx-text-muted small mb-0">
            No saved snapshots yet. Click &ldquo;Save Snapshot Now&rdquo; to record a milestone.
          </p>
        ) : (
          <div className="winx-list">
            {versions.map((ver) => (
              <div key={ver.id} className="winx-list-row">
                <div className="winx-list-main">
                  <div className="winx-list-title">{ver.version_note || 'Saved snapshot'}</div>
                  <div className="winx-list-meta">
                    <span>{new Date(ver.created_at).toLocaleString()}</span>
                    <span className="winx-meta-dot">·</span>
                    <span>{(ver.word_count ?? 0).toLocaleString()} words</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="winx-btn winx-btn-secondary winx-btn-sm"
                  onClick={() => handleRestoreVersion(ver.id)}
                >
                  Restore
                </button>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </form>
  );
}
