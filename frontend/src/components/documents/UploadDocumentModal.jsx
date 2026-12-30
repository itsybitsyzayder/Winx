import { useEffect, useState } from 'react';
import Modal from '../common/Modal.jsx';

const DOC_TYPES = ['Chapter', 'Research', 'Reference', 'Draft', 'Notes'];

export default function UploadDocumentModal({
  isOpen,
  onClose,
  onAdd,
  projects = [],
  defaultProjectId = '',
}) {
  const [selectedFile, setSelectedFile] = useState(null);
  const [docType, setDocType] = useState('Chapter');
  const [projectId, setProjectId] = useState(defaultProjectId);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setSelectedFile(null);
      setDocType('Chapter');
      setProjectId(defaultProjectId || '');
      setError('');
    }
  }, [isOpen, defaultProjectId]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!selectedFile) {
      setError('Select a file to add to the local preview.');
      return;
    }

    const ext = selectedFile.name.split('.').pop()?.toUpperCase() || 'FILE';
    const kb = Math.max(1, Math.round(selectedFile.size / 1024));

    onAdd({
      title: selectedFile.name,
      projectId: projectId || null,
      type: docType,
      format: ext,
      wordCount: Math.max(120, Math.round(selectedFile.size / 6)),
      size: `${kb} KB`,
    });
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      title="Upload Document"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="winx-btn winx-btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="upload-doc-form" className="winx-btn winx-btn-primary">
            Add to Library
          </button>
        </>
      }
    >
      <form id="upload-doc-form" onSubmit={handleSubmit} className="d-flex flex-column gap-3">
        <div className="winx-notice">
          Local preview: selecting a file adds its metadata to React state only. Cloud storage
          and document indexing arrive in a later phase.
        </div>

        <label htmlFor="doc-file-input" className="winx-dropzone">
          <div className="winx-setting-label">
            {selectedFile ? selectedFile.name : 'Choose a file from your computer'}
          </div>
          <div className="winx-setting-hint">
            {selectedFile
              ? `${Math.max(1, Math.round(selectedFile.size / 1024))} KB selected`
              : 'Markdown, plain text, DOCX, or PDF'}
          </div>
          <input
            id="doc-file-input"
            type="file"
            className="d-none"
            accept=".md,.txt,.docx,.pdf"
            onChange={(e) => {
              const file = e.target.files?.[0] || null;
              setSelectedFile(file);
              if (error) setError('');
            }}
          />
        </label>

        {error && <div className="winx-field-error">{error}</div>}

        <div className="row g-3">
          <div className="col-sm-6">
            <label htmlFor="doc-type" className="winx-label">
              Document type
            </label>
            <select
              id="doc-type"
              className="winx-select"
              value={docType}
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
              onChange={(e) => setProjectId(e.target.value)}
            >
              <option value="">Global Library</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </form>
    </Modal>
  );
}
