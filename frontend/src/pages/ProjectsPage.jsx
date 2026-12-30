import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Archive, ArrowRight, MoreHorizontal, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useApp } from '../contexts/AppContext.jsx';
import DropdownMenu from '../components/common/DropdownMenu.jsx';
import EmptyState from '../components/common/EmptyState.jsx';
import Modal from '../components/common/Modal.jsx';
import ProjectModal from '../components/projects/ProjectModal.jsx';

export default function ProjectsPage() {
  const {
    projects,
    projectsLoading,
    projectsError,
    refreshProjects,
    conversations,
    documents,
    memories,
    createProject,
    updateProject,
    toggleArchiveProject,
    deleteProject,
  } = useApp();
  const navigate = useNavigate();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('active'); // active | archived
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projects.filter((p) => {
      if (statusFilter === 'active' && p.archived) return false;
      if (statusFilter === 'archived' && !p.archived) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [projects, searchQuery, statusFilter]);

  const archivedCount = useMemo(() => projects.filter((p) => p.archived).length, [projects]);

  const handleOpenCreate = () => {
    setEditingProject(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (project) => {
    setEditingProject(project);
    setModalOpen(true);
  };

  const handleSave = async (data) => {
    if (editingProject) {
      await updateProject(editingProject.id, data);
    } else {
      const created = await createProject(data);
      if (created) {
        navigate(`/projects/${created.id}`);
      }
    }
  };

  const handleToggleArchive = async (project) => {
    if (busyId) return;
    setBusyId(project.id);
    try {
      await toggleArchiveProject(project.id, project.archived);
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || busyId) return;
    setBusyId(deleteTarget.id);
    try {
      const ok = await deleteProject(deleteTarget.id);
      if (ok) setDeleteTarget(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="winx-page-container">
      <div className="winx-page-header">
        <div>
          <h2 className="winx-page-title">Projects</h2>
          <p className="winx-page-subtitle">
            Dedicated spaces for manuscripts, research notes, and project-scoped instructions.
          </p>
        </div>

        <button type="button" className="winx-btn winx-btn-primary" onClick={handleOpenCreate}>
          <Plus size={15} />
          New Project
        </button>
      </div>

      <div className="winx-toolbar">
        <div className="winx-search-box">
          <Search size={15} />
          <input
            type="search"
            className="winx-input"
            placeholder="Filter projects…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Search projects"
          />
        </div>

        <div className="d-flex align-items-center gap-3 flex-wrap">
          <div className="winx-segmented" role="group" aria-label="Project status filter">
            <button
              type="button"
              className={`winx-segmented-btn ${statusFilter === 'active' ? 'is-active' : ''}`}
              onClick={() => setStatusFilter('active')}
            >
              Active
            </button>
            <button
              type="button"
              className={`winx-segmented-btn ${statusFilter === 'archived' ? 'is-active' : ''}`}
              onClick={() => setStatusFilter('archived')}
            >
              Archived{archivedCount > 0 ? ` (${archivedCount})` : ''}
            </button>
          </div>

          <span className="winx-list-meta">
            {filteredProjects.length} {filteredProjects.length === 1 ? 'project' : 'projects'}
          </span>
        </div>
      </div>

      {projectsLoading && projects.length === 0 ? (
        <div className="winx-typing-line py-4">Loading projects…</div>
      ) : projectsError && projects.length === 0 ? (
        <div className="winx-notice" role="alert">
          <p className="mb-2">{projectsError}</p>
          <button
            type="button"
            className="winx-btn winx-btn-secondary winx-btn-sm"
            onClick={refreshProjects}
          >
            Retry
          </button>
        </div>
      ) : filteredProjects.length === 0 ? (
        <EmptyState
          title={
            searchQuery
              ? 'No matching projects'
              : statusFilter === 'archived'
                ? 'No archived projects'
                : 'No projects yet'
          }
          description={
            searchQuery
              ? 'Try a different keyword or clear the filter.'
              : statusFilter === 'archived'
                ? 'Archived projects appear here and can be restored anytime.'
                : 'Create a project to keep instructions and project-scoped conversations organized together.'
          }
          action={
            statusFilter === 'active' && (
              <button
                type="button"
                className="winx-btn winx-btn-primary"
                onClick={handleOpenCreate}
              >
                New Project
              </button>
            )
          }
        />
      ) : (
        <div className="winx-list">
          {filteredProjects.map((project) => {
            const convCount = conversations.filter((c) => c.projectId === project.id).length;
            const docCount = documents.filter((d) => d.projectId === project.id).length;
            const memCount = memories.filter((m) => m.projectId === project.id).length;
            const isRowBusy = busyId === project.id;

            return (
              <div key={project.id} className="winx-list-row">
                <div className="winx-list-main">
                  <div className="d-flex align-items-center flex-wrap gap-2">
                    <Link to={`/projects/${project.id}`} className="winx-list-title">
                      {project.name}
                    </Link>
                    <span className="winx-tag">{project.category}</span>
                    {project.archived && <span className="winx-tag">Archived</span>}
                  </div>

                  {project.description && <p className="winx-list-desc">{project.description}</p>}

                  <div className="winx-list-meta">
                    <span>
                      {convCount} {convCount === 1 ? 'conversation' : 'conversations'}
                    </span>
                    <span className="winx-meta-dot">·</span>
                    <span>
                      {docCount} {docCount === 1 ? 'document' : 'documents'}
                    </span>
                    <span className="winx-meta-dot">·</span>
                    <span>
                      {memCount} {memCount === 1 ? 'memory' : 'memories'}
                    </span>
                    {project.updatedAt && (
                      <>
                        <span className="winx-meta-dot">·</span>
                        <span>Updated {project.updatedAt}</span>
                      </>
                    )}
                  </div>
                </div>

                <DropdownMenu
                  trigger={({ toggle }) => (
                    <button
                      type="button"
                      className="winx-icon-btn winx-icon-btn-sm"
                      onClick={toggle}
                      disabled={isRowBusy}
                      aria-label={`Actions for ${project.name}`}
                    >
                      <MoreHorizontal size={16} />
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
                          navigate(`/projects/${project.id}`);
                        }}
                      >
                        <ArrowRight size={14} />
                        Open Workspace
                      </button>
                      <button
                        type="button"
                        className="winx-dropdown-item"
                        onClick={() => {
                          close();
                          handleOpenEdit(project);
                        }}
                      >
                        <Pencil size={14} />
                        Edit Details
                      </button>
                      <button
                        type="button"
                        className="winx-dropdown-item"
                        disabled={isRowBusy}
                        onClick={() => {
                          close();
                          handleToggleArchive(project);
                        }}
                      >
                        <Archive size={14} />
                        {project.archived ? 'Restore' : 'Archive'}
                      </button>
                      <div className="winx-dropdown-divider" />
                      <button
                        type="button"
                        className="winx-dropdown-item winx-dropdown-item-danger"
                        disabled={isRowBusy}
                        onClick={() => {
                          close();
                          setDeleteTarget(project);
                        }}
                      >
                        <Trash2 size={14} />
                        Delete
                      </button>
                    </>
                  )}
                </DropdownMenu>
              </div>
            );
          })}
        </div>
      )}

      <ProjectModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSave={handleSave}
        initialProject={editingProject}
      />

      <Modal
        isOpen={Boolean(deleteTarget)}
        title="Delete Project"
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
              {busyId ? 'Deleting…' : 'Delete Project'}
            </button>
          </>
        }
      >
        <p className="winx-text-secondary mb-0">
          Delete <strong>{deleteTarget?.name}</strong>? Its instructions will be removed, while its
          existing conversations will be preserved in your general conversation history.
        </p>
      </Modal>
    </div>
  );
}
