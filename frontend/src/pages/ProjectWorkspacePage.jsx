import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Plus, Upload } from 'lucide-react';
import { useApp } from '../contexts/AppContext.jsx';
import EmptyState from '../components/common/EmptyState.jsx';
import UploadDocumentModal from '../components/documents/UploadDocumentModal.jsx';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'conversations', label: 'Conversations' },
  { id: 'documents', label: 'Documents' },
  { id: 'instructions', label: 'Instructions' },
];

export default function ProjectWorkspacePage() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const {
    projects,
    conversations,
    documents,
    memories,
    createConversation,
    updateProject,
    addDocument,
  } = useApp();

  const project = projects.find((p) => p.id === projectId);
  const [activeTab, setActiveTab] = useState('overview');
  const [instructionsDraft, setInstructionsDraft] = useState(project?.instructions || '');
  const [uploadOpen, setUploadOpen] = useState(false);

  useEffect(() => {
    setInstructionsDraft(project?.instructions || '');
  }, [project?.id, project?.instructions]);

  if (!project) {
    return (
      <div className="winx-page-container winx-page-container-narrow">
        <EmptyState
          title="Project not found"
          description="This project does not exist in local state or has been removed."
          action={
            <Link to="/projects" className="winx-btn winx-btn-primary">
              Back to Projects
            </Link>
          }
        />
      </div>
    );
  }

  const projectConversations = conversations.filter((c) => c.projectId === project.id);
  const projectDocuments = documents.filter((d) => d.projectId === project.id);
  const projectMemories = memories.filter((m) => m.projectId === project.id);

  const handleStartProjectChat = () => {
    const convId = createConversation(
      `Let's continue working on ${project.name}. Summarize our next steps.`,
      { projectId: project.id, title: `${project.name} — Session` },
    );
    navigate(`/chat/${convId}`);
  };

  const handleSaveInstructions = (e) => {
    e.preventDefault();
    updateProject(project.id, { instructions: instructionsDraft });
  };

  return (
    <div className="winx-page-container">
      <div className="winx-page-header">
        <div>
          <div className="d-flex align-items-center gap-2 mb-1">
            <span className="winx-tag">{project.category}</span>
            <span className="winx-list-meta">Updated {project.updatedAt}</span>
          </div>
          <h2 className="winx-page-title">{project.name}</h2>
          <p className="winx-page-subtitle">{project.description}</p>
        </div>

        <div className="d-flex align-items-center gap-2 flex-wrap">
          <button
            type="button"
            className="winx-btn winx-btn-secondary"
            onClick={() => setUploadOpen(true)}
          >
            <Upload size={14} />
            Add Document
          </button>
          <button
            type="button"
            className="winx-btn winx-btn-primary"
            onClick={handleStartProjectChat}
          >
            <Plus size={15} />
            New Chat
          </button>
        </div>
      </div>

      <div className="winx-tabs" role="tablist" aria-label="Project workspace sections">
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            className={`winx-tab ${activeTab === id ? 'is-active' : ''}`}
            onClick={() => setActiveTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {activeTab === 'overview' && (
        <div>
          <div className="winx-workspace-summary">
            <span>
              <strong>{projectConversations.length}</strong>{' '}
              {projectConversations.length === 1 ? 'conversation' : 'conversations'}
            </span>
            <span>
              <strong>{projectDocuments.length}</strong>{' '}
              {projectDocuments.length === 1 ? 'document' : 'documents'}
            </span>
            <span>
              <strong>{projectMemories.length}</strong>{' '}
              {projectMemories.length === 1 ? 'memory' : 'memories'}
            </span>
          </div>

          <section className="winx-settings-section">
            <div className="d-flex align-items-center justify-content-between mb-2">
              <h3 className="winx-section-title mb-0">Project Instructions</h3>
              <button
                type="button"
                className="winx-btn-link"
                onClick={() => setActiveTab('instructions')}
              >
                Edit instructions
              </button>
            </div>
            <div className="winx-prose-block">
              {project.instructions ||
                'No project-specific instructions added yet. Add POV, tone, or canon rules in the Instructions tab.'}
            </div>
          </section>

          <section className="winx-settings-section">
            <div className="d-flex align-items-center justify-content-between mb-2">
              <h3 className="winx-section-title mb-0">Project Memories</h3>
              <Link to="/memory" className="winx-btn-link">
                Manage in Memory
              </Link>
            </div>
            {projectMemories.length === 0 ? (
              <p className="winx-text-muted mb-0">No project-scoped memories recorded yet.</p>
            ) : (
              <div className="winx-list">
                {projectMemories.map((mem) => (
                  <div key={mem.id} className="winx-list-row">
                    <div className="winx-list-main">
                      <p className="winx-notebook-entry">{mem.content}</p>
                      <div className="winx-list-meta">
                        {mem.category}
                        <span className="winx-meta-dot">·</span>
                        {mem.source}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === 'conversations' && (
        <div>
          {projectConversations.length === 0 ? (
            <EmptyState
              title="No project conversations yet"
              description="Start a conversation scoped to this project's instructions and materials."
              action={
                <button
                  type="button"
                  className="winx-btn winx-btn-primary"
                  onClick={handleStartProjectChat}
                >
                  New Chat
                </button>
              }
            />
          ) : (
            <div className="winx-list">
              {projectConversations.map((conv) => (
                <div key={conv.id} className="winx-list-row">
                  <div className="winx-list-main">
                    <Link to={`/chat/${conv.id}`} className="winx-list-title">
                      {conv.title}
                    </Link>
                    <div className="winx-list-meta">
                      {conv.messages.length} messages
                      <span className="winx-meta-dot">·</span>
                      Updated {conv.updatedAt}
                    </div>
                  </div>
                  <Link to={`/chat/${conv.id}`} className="winx-btn winx-btn-ghost winx-btn-sm">
                    Open
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'documents' && (
        <div>
          {projectDocuments.length === 0 ? (
            <EmptyState
              title="No project documents yet"
              description="Add chapters, outlines, or reference notes to organize them inside this project."
              action={
                <button
                  type="button"
                  className="winx-btn winx-btn-primary"
                  onClick={() => setUploadOpen(true)}
                >
                  Add Document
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
                    <th>Words</th>
                    <th>Size</th>
                    <th>Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {projectDocuments.map((doc) => (
                    <tr key={doc.id}>
                      <td>{doc.title}</td>
                      <td className="winx-text-secondary">{doc.type}</td>
                      <td className="winx-text-secondary winx-tabular-nums">
                        {doc.wordCount.toLocaleString()}
                      </td>
                      <td className="winx-text-secondary winx-tabular-nums">{doc.size}</td>
                      <td className="winx-text-muted">{doc.updatedAt}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === 'instructions' && (
        <form onSubmit={handleSaveInstructions} className="winx-page-container-narrow">
          <h3 className="winx-section-title">Project Instructions</h3>
          <p className="winx-section-desc">
            Applied only inside <strong>{project.name}</strong> and takes precedence over global
            defaults. Saved in local React state during Phase 1.
          </p>
          <textarea
            className="winx-textarea mb-3"
            rows={8}
            value={instructionsDraft}
            onChange={(e) => setInstructionsDraft(e.target.value)}
            placeholder="Define narrative POV, canon constraints, formatting preferences, or domain rules…"
            aria-label="Project instructions"
          />
          <div className="d-flex justify-content-end">
            <button type="submit" className="winx-btn winx-btn-primary">
              Save Instructions
            </button>
          </div>
        </form>
      )}

      <UploadDocumentModal
        isOpen={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onAdd={addDocument}
        projects={projects}
        defaultProjectId={project.id}
      />
    </div>
  );
}
