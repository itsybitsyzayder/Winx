import { useEffect, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import Modal from '../common/Modal.jsx';
import { getDocumentApi } from '../../services/api.js';

export default function DocumentViewerModal({
  documentId,
  onClose,
  onSave,
  onDownload,
  onReprocess,
}) {
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [contentDraft, setContentDraft] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!documentId) {
      setDoc(null);
      setEditing(false);
      return undefined;
    }

    let ignore = false;
    setLoading(true);
    setError('');
    setEditing(false);

    getDocumentApi(documentId)
      .then((res) => {
        if (ignore) return;
        setDoc(res.document);
        setTitleDraft(res.document.title || '');
        setContentDraft(res.document.extracted_text || '');
      })
      .catch((err) => {
        if (!ignore) setError(err?.message || 'Unable to load document.');
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });

    return () => {
      ignore = true;
    };
  }, [documentId]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!doc || saving || !titleDraft.trim()) return;
    setSaving(true);
    setError('');
    try {
      const updated = await onSave(doc.id, {
        title: titleDraft.trim(),
        content: contentDraft,
      });
      if (updated) {
        setDoc((prev) => ({
          ...prev,
          title: updated.title,
          extracted_text: contentDraft,
          word_count: updated.wordCount,
        }));
        setEditing(false);
      }
    } catch (err) {
      setError(err?.message || 'Unable to save document.');
    } finally {
      setSaving(false);
    }
  };

  const handleReprocess = async () => {
    if (!doc) return;
    setLoading(true);
    try {
      const updated = await onReprocess(doc.id);
      if (updated) {
        const fresh = await getDocumentApi(doc.id);
        setDoc(fresh.document);
        setContentDraft(fresh.document.extracted_text || '');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={Boolean(documentId)}
      title={doc ? doc.title : 'Document'}
      onClose={() => !saving && onClose()}
      footer={
        doc ? (
          <>
            {doc.has_original_file && (
              <button
                type="button"
                className="winx-btn winx-btn-ghost winx-btn-sm me-auto"
                onClick={() => onDownload(doc.id)}
              >
                <Download size={14} />
                Download Original
              </button>
            )}

            {editing ? (
              <>
                <button
                  type="button"
                  className="winx-btn winx-btn-secondary"
                  disabled={saving}
                  onClick={() => setEditing(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="doc-edit-form"
                  className="winx-btn winx-btn-primary"
                  disabled={saving || !titleDraft.trim()}
                >
                  {saving ? 'Saving…' : 'Save Changes'}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="winx-btn winx-btn-secondary"
                  onClick={() => setEditing(true)}
                >
                  Edit
                </button>
                <button type="button" className="winx-btn winx-btn-primary" onClick={onClose}>
                  Close
                </button>
              </>
            )}
          </>
        ) : (
          <button type="button" className="winx-btn winx-btn-secondary" onClick={onClose}>
            Close
          </button>
        )
      }
    >
      {loading ? (
        <div className="winx-typing-line py-3">Loading document…</div>
      ) : error && !doc ? (
        <div className="winx-field-error">{error}</div>
      ) : doc ? (
        <div className="d-flex flex-column gap-3">
          <div className="winx-list-meta">
            <span>{doc.document_type}</span>
            <span className="winx-meta-dot">·</span>
            <span>{doc.source_type === 'created' ? 'Created in Winx' : doc.file_name}</span>
            <span className="winx-meta-dot">·</span>
            <span>{(doc.word_count ?? 0).toLocaleString()} words</span>
            <span className="winx-meta-dot">·</span>
            <span>Status: {doc.processing_status}</span>
          </div>

          {doc.processing_status === 'failed' && (
            <div className="winx-notice">
              <div className="winx-field-error mt-0 mb-2">
                {doc.processing_error || 'Text extraction failed.'}
              </div>
              <button
                type="button"
                className="winx-btn winx-btn-secondary winx-btn-sm"
                onClick={handleReprocess}
              >
                <RefreshCw size={13} />
                Reprocess File
              </button>
            </div>
          )}

          {editing ? (
            <form id="doc-edit-form" onSubmit={handleSave} className="d-flex flex-column gap-3">
              <div>
                <label htmlFor="doc-edit-title" className="winx-label">
                  Title
                </label>
                <input
                  id="doc-edit-title"
                  type="text"
                  className="winx-input"
                  value={titleDraft}
                  maxLength={200}
                  onChange={(e) => setTitleDraft(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="doc-edit-content" className="winx-label">
                  Text content
                </label>
                <textarea
                  id="doc-edit-content"
                  className="winx-textarea"
                  rows={12}
                  value={contentDraft}
                  onChange={(e) => setContentDraft(e.target.value)}
                />
              </div>
              {error && <div className="winx-field-error">{error}</div>}
            </form>
          ) : (
            <div
              className="winx-prose-block"
              style={{ whiteSpace: 'pre-wrap', maxHeight: '46vh', overflowY: 'auto' }}
            >
              {doc.extracted_text || 'No extracted text available for this document.'}
            </div>
          )}
        </div>
      ) : null}
    </Modal>
  );
}
