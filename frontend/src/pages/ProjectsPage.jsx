import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ArrowRight, MoreHorizontal, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useApp } from '../contexts/AppContext.jsx';
import DropdownMenu from '../components/common/DropdownMenu.jsx';
import EmptyState from '../components/common/EmptyState.jsx';
import ProjectModal from '../components/projects/ProjectModal.jsx';

export default function ProjectsPage() {
  const {
    projects,
    conversations,
    documents,
    memories,
    createProject,
    updateProject,
    deleteProject,
  } = useApp();
  const navigate = useNavigate();

  const [searchQuery, setSearchQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState(null);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q),
    );
  }, [projects, searchQuery]);

  const handleOpenCreate = () => {
    setEditingProject(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (project) => {
    setEditingProject(project);
    setModalOpen(true);
  };

  const handleSave = (data) => {
    if (editingProject) {
      updateProject(editingProject.id, data);
    } else {
      const created = createProject(data);
      if (created) {
        navigate(`/projects/${created.id}`);
      }
    }
  };

  return (
    <div className="winx-page-container">
      <div className="winx-page-header">
        <div>
          <h2 className="winx-page-title">Projects</h2>
          <p className="winx-page-subtitle">
            Dedicated spaces for manuscripts, research notes, and project-scoped conversations.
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
        <span className="winx-list-meta">
          {filteredProjects.length} {filteredProjects.length === 1 ? 'project' : 'projects'}
        </span>
      </div>

      {filteredProjects.length === 0 ? (
        <EmptyState
          title={searchQuery ? 'No matching projects' : 'No projects yet'}
          description={
            searchQuery
              ? 'Try a different keyword or clear the filter.'
              : 'Create a project to keep chapters, instructions, and conversations organized together.'
          }
          action={
            <button type="button" className="winx-btn winx-btn-primary" onClick={handleOpenCreate}>
              New Project
            </button>
          }
        />
      ) : (
        <div className="winx-list">
          {filteredProjects.map((project) => {
            const convCount = conversations.filter((c) => c.projectId === project.id).length;
            const docCount = documents.filter((d) => d.projectId === project.id).length;
            const memCount = memories.filter((m) => m.projectId === project.id).length;

            return (
              <div key={project.id} className="winx-list-row">
                <div className="winx-list-main">
                  <div className="d-flex align-items-center flex-wrap gap-2">
                    <Link to={`/projects/${project.id}`} className="winx-list-title">
                      {project.name}
                    </Link>
                    <span className="winx-tag">{project.category}</span>
                  </div>

                  <p className="winx-list-desc">{project.description}</p>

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
                    <span className="winx-meta-dot">·</span>
                    <span>Updated {project.updatedAt}</span>
                  </div>
                </div>

                <DropdownMenu
                  trigger={({ toggle }) => (
                    <button
                      type="button"
                      className="winx-icon-btn winx-icon-btn-sm"
                      onClick={toggle}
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
                      <div className="winx-dropdown-divider" />
                      <button
                        type="button"
                        className="winx-dropdown-item winx-dropdown-item-danger"
                        onClick={() => {
                          close();
                          deleteProject(project.id);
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
    </div>
  );
}
