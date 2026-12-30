import { useMemo, useState } from 'react';
import { Download, Eye, MoreHorizontal, Search, Trash2, Upload } from 'lucide-react';
import { useApp } from '../contexts/AppContext.jsx';
import DropdownMenu from '../components/common/DropdownMenu.jsx';
import EmptyState from '../components/common/EmptyState.jsx';
import UploadDocumentModal from '../components/documents/UploadDocumentModal.jsx';

const TYPE_FILTERS = ['All', 'Chapter', 'Research', 'Reference', 'Draft', 'Notes'];

export default function LibraryPage() {
  const { documents, projects, addDocument, deleteDocument, showToast } = useApp();
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('All');
  const [uploadOpen, setUploadOpen] = useState(false);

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
      if (!q) return true;
      const projName = doc.projectId ? projectNameById[doc.projectId] || '' : 'global library';
      return (
        doc.title.toLowerCase().includes(q) ||
        doc.format.toLowerCase().includes(q) ||
        projName.toLowerCase().includes(q)
      );
    });
  }, [documents, searchQuery, typeFilter, projectNameById]);

  return (
    <div className="winx-page-container">
      <div className="winx-page-header">
        <div>
          <h2 className="winx-page-title">Library</h2>
          <p className="winx-page-subtitle">
            Chapters, drafts, and reference files across your workspace.
          </p>
        </div>

        <button
          type="button"
          className="winx-btn winx-btn-primary"
          onClick={() => setUploadOpen(true)}
        >
          <Upload size={15} />
          Upload Document
        </button>
      </div>

      <div className="winx-toolbar">
        <div className="winx-search-box">
          <Search size={15} />
          <input
            type="search"
            className="winx-input"
            placeholder="Filter by title, format, or project…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Search library documents"
          />
        </div>

        <div className="d-flex align-items-center gap-3 flex-wrap">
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

      {filteredDocs.length === 0 ? (
        <EmptyState
          title={searchQuery || typeFilter !== 'All' ? 'No matching documents' : 'Library is empty'}
          description="Upload a document to preview library metadata. Cloud storage and chunk indexing arrive in a later phase."
          action={
            <button
              type="button"
              className="winx-btn winx-btn-primary"
              onClick={() => setUploadOpen(true)}
            >
              Upload Document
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
                <th>Updated</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {filteredDocs.map((doc) => (
                <tr key={doc.id}>
                  <td>
                    <div>{doc.title}</div>
                    <div className="winx-list-meta">
                      {doc.format}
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
                              showToast(
                                `Document preview for "${doc.title}" will connect to Supabase Storage in a later phase.`,
                              );
                            }}
                          >
                            <Eye size={14} />
                            Preview (Phase 3+)
                          </button>
                          <button
                            type="button"
                            className="winx-dropdown-item"
                            onClick={() => {
                              close();
                              showToast(
                                'File downloads will be enabled once Supabase Storage is connected.',
                              );
                            }}
                          >
                            <Download size={14} />
                            Download (Phase 3+)
                          </button>
                          <div className="winx-dropdown-divider" />
                          <button
                            type="button"
                            className="winx-dropdown-item winx-dropdown-item-danger"
                            onClick={() => {
                              close();
                              deleteDocument(doc.id);
                            }}
                          >
                            <Trash2 size={14} />
                            Remove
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
        onAdd={addDocument}
        projects={projects}
      />
    </div>
  );
}
