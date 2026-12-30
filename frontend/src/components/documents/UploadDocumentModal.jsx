import { useEffect, useState } from 'react';
import Modal from '../common/Modal.jsx';

const DOC_TYPES = ['Chapter', 'Research', 'Reference', 'Draft', 'Notes', 'Document'];

export default function UploadDocumentModal({
  isOpen,
  onClose,
  onUpload,
  onCreateText,
  projects = [],
  defaultProjectId = '',
  initialMode = 'upload',
}) {
  const [mode, setMode] = useState(initialMode); // upload | create
  const [selectedFile, setSelectedFile] = useState(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [content, setContent] = useState('');
  const [docType, setDocType] = useState('Document');
  const [projectId, setProjectId] = useState(defaultProjectId);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setSelectedFile(null);
      setTitle('');
      setDescription('');
      setContent('');
      setDocType(initialMode === 'create' ? 'Notes' : 'Document');
      setProjectId(defaultProjectId || '');
      setSubmitting(false);
      setError('');
    }
  }, [isOpen, defaultProjectId, initialMode]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    if (mode === 'upload') {
      if (!selectedFile) {
        setError('Choose a supported file (.txt, .md, .markdown, .docx, .pdf).');
        return;
      }
      setSubmitting(true);
      try {
        await onUpload({
          file: selectedFile,
          title: title.trim() || selectedFile.name,
          description: description.trim(),
          documentType: docType,
          projectId: projectId || '',
        });
        onClose();
      } catch (err) {
        setError(err?.message || 'Unable to upload document.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!title.trim()) {
      setError('Document title is required.');
      return;
    }

    setSubmitting(true);
    try {
      await onCreateText({
        title: title.trim(),
        description: description.trim(),
        documentType: docType,
        projectId: projectId || null,
        content,
      });
      onClose();
    } catch (err) {
      setError(err?.message || 'Unable to create document.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      title={mode === 'upload' ? 'Upload Document' : 'Create Text Document'}
      onClose={() => !submitting && onClose()}
      footer={
        <>
          <button
            type="button"
            className="winx-btn winx-btn-secondary"
            disabled={submitting}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="submit"
            form="upload-doc-form"
            className="winx-btn winx-btn-primary"
            disabled={submitting}
          >
            {submitting
              ? mode === 'upload'
                ? 'Uploading…'
                : 'Creating…'
              : mode === 'upload'
                ? 'Upload Document'
                : 'Create Document'}
          </button>
        </>
      }
    >
      <form id="upload-doc-form" onSubmit={handleSubmit} className="d-flex flex-column gap-3">
        <div className="winx-segmented align-self-start" role="group" aria-label="Document source">
          <button
            type="button"
            className={`winx-segmented-btn ${mode === 'upload' ? 'is-active' : ''}`}
            disabled={submitting}
            onClick={() => {
              setMode('upload');
              setError('');
            }}
          >
            Upload File
          </button>
          <button
            type="button"
            className={`winx-segmented-btn ${mode === 'create' ? 'is-active' : ''}`}
            disabled={submitting}
            onClick={() => {
              setMode('create');
              setError('');
            }}
          >
            Write in Winx
          </button>
        </div>

        {mode === 'upload' && (
          <label htmlFor="doc-file-input" className="winx-dropzone">
            <div className="winx-setting-label">
              {selectedFile ? selectedFile.name : 'Choose a file from your computer'}
            </div>
            <div className="winx-setting-hint">
              {selectedFile
                ? `${Math.max(1, Math.round(selectedFile.size / 1024))} KB selected`
                : 'Supported: .txt, .md, .markdown, .docx, .pdf (max 15 MB)'}
            </div>
            <input
              id="doc-file-input"
              type="file"
              className="d-none"
              accept=".txt,.md,.markdown,.docx,.pdf"
              disabled={submitting}
              onChange={(e) => {
                const file = e.target.files?.[0] || null;
                setSelectedFile(file);
                if (file && !title) setTitle(file.name);
                if (error) setError('');
              }}
            />
          </label>
        )}

        <div>
          <label htmlFor="doc-title-input" className="winx-label">
            Title
          </label>
          <input
            id="doc-title-input"
            type="text"
            className="winx-input"
            placeholder={mode === 'upload' ? 'Optional custom title' : 'e.g., Worldbuilding Notes'}
            value={title}
            maxLength={200}
            disabled={submitting}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>

        <div>
          <label htmlFor="doc-desc-input" className="winx-label">
            Description (optional)
          </label>
          <input
            id="doc-desc-input"
            type="text"
            className="winx-input"
            placeholder="Short summary of this document"
            value={description}
            maxLength={1000}
            disabled={submitting}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div className="row g-3">
          <div className="col-sm-6">
            <label htmlFor="doc-type" className="winx-label">
              Document type
            </label>
            <select
              id="doc-type"
              className="winx-select"
              value={docType}
              disabled={submitting}
              onChange={(e) => setDocType(e.target.value)}
            >
              {DOC_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="col-sm-6">
            <label htmlFor="doc-project" className="winx-label">
              Project
            </label>
            <select
              id="doc-project"
              className="winx-select"
              value={projectId}
              disabled={submitting}
              onChange={(e) => setProjectId(e.target.value)}
            >
              <option value="">Global Library</option>
              {projects
                .filter((p) => !p.archived)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
          </div>
        </div>

        {mode === 'create' && (
          <div>
            <label htmlFor="doc-content-input" className="winx-label">
              Content (Markdown supported)
            </label>
            <textarea
              id="doc-content-input"
              className="winx-textarea"
              rows={7}
              value={content}
              disabled={submitting}
              placeholder="Write or paste your notes, outline, or reference material…"
              onChange={(e) => setContent(e.target.value)}
            />
          </div>
        )}

        {error && <div className="winx-field-error">{error}</div>}
      </form>
    </Modal>
  );
}
