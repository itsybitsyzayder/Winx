import { useMemo, useState } from 'react';
import { Download, Eye, MoreHorizontal, Plus, RefreshCw, Search, Trash2, Upload } from 'lucide-react';
import { useApp } from '../contexts/AppContext.jsx';
import DropdownMenu from '../components/common/DropdownMenu.jsx';
import EmptyState from '../components/common/EmptyState.jsx';
import Modal from '../components/common/Modal.jsx';
import UploadDocumentModal from '../components/documents/UploadDocumentModal.jsx';
import DocumentViewerModal from '../components/documents/DocumentViewerModal.jsx';

const TYPE_FILTERS = ['All', 'Chapter', 'Research', 'Reference', 'Draft', 'Notes', 'Document'];

const STATUS_LABELS = {
  completed: 'Ready',
  not_required: 'Ready',
  pending: 'Pending',
  processing: 'Processing',
  failed: 'Extraction failed',
};

export default function LibraryPage() {
  const {
    documents,
    documentsLoading,
    documentsError,
    refreshDocuments,
    projects,
    uploadDocument,
    createDocument,
    updateDocument,
    reprocessDocument,
    reindexDocument,
    removeDocumentIndex,
    downloadDocument,
    deleteDocument,
  } = useApp();

  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('All');
  const [projectFilter, setProjectFilter] = useState('all'); // all | library | <projectId>
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadMode, setUploadMode] = useState('upload');
  const [viewingDocId, setViewingDocId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const projectNameById = useMemo(() => {
    const map = {};
    projects.forEach((p) => {
      map[p.id] = p.name;
    });
    return map;
  }, [projects]);

  const filteredDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return documents.filter((doc) => {
      if (typeFilter !== 'All' && doc.type !== typeFilter) return false;
      if (projectFilter === 'library' && doc.projectId !== null) return false;
      if (projectFilter !== 'all' && projectFilter !== 'library' && doc.projectId !== projectFilter) {
        return false;
      }
      if (!q) return true;
      const projName = doc.projectId ? projectNameById[doc.projectId] || '' : 'global library';
      return (
        doc.title.toLowerCase().includes(q) ||
        doc.description.toLowerCase().includes(q) ||
        doc.format.toLowerCase().includes(q) ||
        projName.toLowerCase().includes(q)
      );
    });
  }, [documents, searchQuery, typeFilter, projectFilter, projectNameById]);

  const openModal = (mode) => {
    setUploadMode(mode);
    setUploadOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || busyId) return;
    setBusyId(deleteTarget.id);
    try {
      const ok = await deleteDocument(deleteTarget.id);
      if (ok) setDeleteTarget(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="winx-page-container">
      <div className="winx-page-header">
        <div>
          <h2 className="winx-page-title">Library</h2>
          <p className="winx-page-subtitle">
            Uploaded manuscripts, notes, and reference documents stored privately in Supabase.
          </p>
        </div>

        <div className="d-flex align-items-center gap-2 flex-wrap">
          <button
            type="button"
            className="winx-btn winx-btn-secondary"
            onClick={() => openModal('create')}
          >
            <Plus size={15} />
            New Document
          </button>
          <button
            type="button"
            className="winx-btn winx-btn-primary"
            onClick={() => openModal('upload')}
          >
            <Upload size={15} />
            Upload File
          </button>
        </div>
      </div>

      <div className="winx-toolbar">
        <div className="winx-search-box">
          <Search size={15} />
          <input
            type="search"
            className="winx-input"
            placeholder="Filter by title, description, or format…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Search library documents"
          />
        </div>

        <div className="d-flex align-items-center gap-2 flex-wrap">
          <select
            aria-label="Filter by project"
            className="winx-select winx-select-inline"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
          >
            <option value="all">All projects</option>
            <option value="library">Global Library</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by document type"
            className="winx-select winx-select-inline"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
          >
            {TYPE_FILTERS.map((type) => (
              <option key={type} value={type}>
                {type === 'All' ? 'All types' : type}
              </option>
            ))}
          </select>

          <span className="winx-list-meta">
            {filteredDocs.length} {filteredDocs.length === 1 ? 'file' : 'files'}
          </span>
        </div>
      </div>

      {documentsLoading && documents.length === 0 ? (
        <div className="winx-typing-line py-4">Loading documents…</div>
      ) : documentsError && documents.length === 0 ? (
        <div className="winx-notice" role="alert">
          <p className="mb-2">{documentsError}</p>
          <button
            type="button"
            className="winx-btn winx-btn-secondary winx-btn-sm"
            onClick={refreshDocuments}
          >
            Retry
          </button>
        </div>
      ) : filteredDocs.length === 0 ? (
        <EmptyState
          title={
            searchQuery || typeFilter !== 'All' || projectFilter !== 'all'
              ? 'No matching documents'
              : 'Library is empty'
          }
          description="Upload a supported file (.txt, .md, .docx, .pdf) or write a new document directly inside Winx."
          action={
            <button
              type="button"
              className="winx-btn winx-btn-primary"
              onClick={() => openModal('upload')}
            >
              Upload File
            </button>
          }
        />
      ) : (
        <div className="winx-table-wrap">
          <table className="winx-table">
            <thead>
              <tr>
                <th>Document</th>
                <th>Type</th>
                <th>Project</th>
                <th>Length</th>
                <th>Status</th>
                <th>Updated</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {filteredDocs.map((doc) => (
                <tr key={doc.id}>
                  <td>
                    <button
                      type="button"
                      className="winx-btn-link text-start"
                      onClick={() => setViewingDocId(doc.id)}
                    >
                      {doc.title}
                    </button>
                    <div className="winx-list-meta">
                      {doc.sourceType === 'created' ? 'Created in Winx' : doc.format}
                      <span className="winx-meta-dot">·</span>
                      {doc.size}
                    </div>
                  </td>
                  <td className="winx-text-secondary">{doc.type}</td>
                  <td className="winx-text-secondary">
                    {doc.projectId ? projectNameById[doc.projectId] || 'Project' : 'Global Library'}
                  </td>
                  <td className="winx-text-secondary winx-tabular-nums">
                    {doc.wordCount.toLocaleString()} words
                  </td>
                  <td className="winx-text-secondary">
                    <span
                      className={`winx-status-dot ${
                        doc.indexingStatus === 'completed'
                          ? 'winx-status-dot-success'
                          : doc.indexingStatus === 'failed' || doc.processingStatus === 'failed'
                            ? 'winx-status-dot-warning'
                            : ''
                      }`}
                    />
                    {doc.indexingStatus === 'completed'
                      ? 'Indexed'
                      : doc.indexingStatus === 'failed'
                        ? 'Index failed'
                        : STATUS_LABELS[doc.processingStatus] || doc.processingStatus}
                  </td>
                  <td className="winx-text-muted">{doc.updatedAt}</td>
                  <td className="text-end">
                    <DropdownMenu
                      trigger={({ toggle }) => (
                        <button
                          type="button"
                          className="winx-icon-btn winx-icon-btn-sm"
                          onClick={toggle}
                          aria-label={`Actions for ${doc.title}`}
                        >
                          <MoreHorizontal size={15} />
                        </button>
                      )}
                    >
                      {({ close }) => (
                        <>
                          <button
                            type="button"
                            className="winx-dropdown-item"
                            onClick={() => {
                              close();
                              setViewingDocId(doc.id);
                            }}
                          >
                            <Eye size={14} />
                            Preview / Edit
                          </button>
                          {doc.hasOriginalFile && (
                            <button
                              type="button"
                              className="winx-dropdown-item"
                              onClick={() => {
                                close();
                                downloadDocument(doc.id);
                              }}
                            >
                              <Download size={14} />
                              Download Original
                            </button>
                          )}
                          {doc.hasOriginalFile && (
                            <button
                              type="button"
                              className="winx-dropdown-item"
                              onClick={() => {
                                close();
                                reprocessDocument(doc.id);
                              }}
                            >
                              <RefreshCw size={14} />
                              Reprocess Text
                            </button>
                          )}
                          <button
                            type="button"
                            className="winx-dropdown-item"
                            onClick={() => {
                              close();
                              reindexDocument(doc.id);
                            }}
                          >
                            <RefreshCw size={14} />
                            Index / Re-index
                          </button>
                          {doc.indexingStatus === 'completed' && (
                            <button
                              type="button"
                              className="winx-dropdown-item"
                              onClick={() => {
                                close();
                                removeDocumentIndex(doc.id);
                              }}
                            >
                              <Trash2 size={14} />
                              Remove from Index
                            </button>
                          )}
                          <div className="winx-dropdown-divider" />
                          <button
                            type="button"
                            className="winx-dropdown-item winx-dropdown-item-danger"
                            onClick={() => {
                              close();
                              setDeleteTarget(doc);
                            }}
                          >
                            <Trash2 size={14} />
                            Delete
                          </button>
                        </>
                      )}
                    </DropdownMenu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <UploadDocumentModal
        isOpen={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUpload={uploadDocument}
        onCreateText={createDocument}
        projects={projects}
        initialMode={uploadMode}
      />

      <DocumentViewerModal
        documentId={viewingDocId}
        onClose={() => setViewingDocId(null)}
        onSave={updateDocument}
        onDownload={downloadDocument}
        onReprocess={reprocessDocument}
      />

      <Modal
        isOpen={Boolean(deleteTarget)}
        title="Delete Document"
        onClose={() => !busyId && setDeleteTarget(null)}
        footer={
          <>
            <button
              type="button"
              className="winx-btn winx-btn-secondary"
              disabled={Boolean(busyId)}
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="winx-btn winx-btn-primary"
              disabled={Boolean(busyId)}
              onClick={handleConfirmDelete}
            >
              {busyId ? 'Deleting…' : 'Delete Permanently'}
            </button>
          </>
        }
      >
        <p className="winx-text-secondary mb-0">
          Delete <strong>{deleteTarget?.title}</strong> and its stored file? This action cannot be
          undone.
        </p>
      </Modal>
    </div>
  );
}
