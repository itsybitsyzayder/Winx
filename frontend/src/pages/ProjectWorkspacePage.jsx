import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowDown, ArrowUp, Plus, Trash2, Upload } from 'lucide-react';
import { useApp } from '../contexts/AppContext.jsx';
import {
  createChapterApi,
  deleteChapterApi,
  listChaptersApi,
  reindexSourceApi,
  reorderChaptersApi,
} from '../services/api.js';
import EmptyState from '../components/common/EmptyState.jsx';
import Modal from '../components/common/Modal.jsx';
import UploadDocumentModal from '../components/documents/UploadDocumentModal.jsx';
import DocumentViewerModal from '../components/documents/DocumentViewerModal.jsx';
import ChapterEditor from '../components/documents/ChapterEditor.jsx';
import MemoryModal, { MEMORY_CATEGORY_LABEL_MAP } from '../components/memory/MemoryModal.jsx';
import StoryWorkspacePanel from '../components/story/StoryWorkspacePanel.jsx';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'chapters', label: 'Chapters' },
  { id: 'documents', label: 'Documents' },
  { id: 'story', label: 'Story' },
  { id: 'conversations', label: 'Conversations' },
  { id: 'memory', label: 'Memory' },
  { id: 'instructions', label: 'Instructions' },
];

export default function ProjectWorkspacePage() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const {
    projects,
    loadingProjectId,
    loadProject,
    conversations,
    documents,
    memories,
    addMemory,
    approveMemory,
    rejectMemory,
    deleteMemory,
    createConversation,
    saveProjectInstructions,
    toggleProjectInstructions,
    clearProjectInstructions,
    assignConversationToProject,
    uploadDocument,
    createDocument,
    updateDocument,
    reprocessDocument,
    downloadDocument,
    showToast,
  } = useApp();

  const project = projects.find((p) => p.id === projectId);
  const [activeTab, setActiveTab] = useState('overview');
  const [instructionsDraft, setInstructionsDraft] = useState(project?.instructions || '');
  const [instructionsEnabled, setInstructionsEnabled] = useState(
    project?.instructionsEnabled !== false,
  );
  const [savingInstructions, setSavingInstructions] = useState(false);
  const [startingChat, setStartingChat] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [viewingDocId, setViewingDocId] = useState(null);
  const [memoryModalOpen, setMemoryModalOpen] = useState(false);

  // Project chapters state (Phase 6)
  const [chapters, setChapters] = useState([]);
  const [chaptersLoading, setChaptersLoading] = useState(false);
  const [chaptersError, setChaptersError] = useState('');
  const [activeChapterId, setActiveChapterId] = useState(null);
  const [newChapterOpen, setNewChapterOpen] = useState(false);
  const [newChapterTitle, setNewChapterTitle] = useState('');
  const [creatingChapter, setCreatingChapter] = useState(false);
  const [deleteChapterTarget, setDeleteChapterTarget] = useState(null);
  const [reordering, setReordering] = useState(false);

  const loadProjectChapters = useCallback(async () => {
    if (!projectId) return;
    setChaptersLoading(true);
    setChaptersError('');
    try {
      const res = await listChaptersApi(projectId, { limit: 200 });
      setChapters(res.chapters ?? []);
    } catch (err) {
      setChaptersError(err?.message || 'Unable to load chapters.');
    } finally {
      setChaptersLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    if (projectId && !project) {
      loadProject(projectId);
    }
  }, [projectId, project, loadProject]);

  useEffect(() => {
    setActiveChapterId(null);
    loadProjectChapters();
  }, [loadProjectChapters]);

  useEffect(() => {
    setInstructionsDraft(project?.instructions || '');
    setInstructionsEnabled(project?.instructionsEnabled !== false);
  }, [project?.id, project?.instructions, project?.instructionsEnabled]);

  if (!project && loadingProjectId === projectId) {
    return (
      <div className="winx-page-container winx-page-container-narrow">
        <div className="winx-typing-line py-4">Loading project…</div>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="winx-page-container winx-page-container-narrow">
        <EmptyState
          title="Project not found"
          description="This project does not exist or has been removed."
          action={
            <Link to="/projects" className="winx-btn winx-btn-primary">
              Back to Projects
            </Link>
          }
        />
      </div>
    );
  }

  const projectConversations = conversations.filter(
    (c) => c.projectId === project.id && !c.archived,
  );
  const projectDocuments = documents.filter((d) => d.projectId === project.id);
  // Strictly isolate memories belonging ONLY to this project
  const projectMemories = memories.filter(
    (m) => m.scope === 'project' && m.projectId === project.id && m.status !== 'rejected' && m.status !== 'superseded',
  );

  const handleStartProjectChat = async () => {
    if (startingChat) return;
    setStartingChat(true);
    try {
      const convId = await createConversation('', {
        projectId: project.id,
        title: 'New conversation',
      });
      if (convId) {
        navigate(`/chat/${convId}`);
      }
    } finally {
      setStartingChat(false);
    }
  };

  const handleSaveInstructions = async (e) => {
    e.preventDefault();
    if (savingInstructions) return;
    setSavingInstructions(true);
    try {
      await saveProjectInstructions(project.id, {
        instructions: instructionsDraft,
        isEnabled: instructionsEnabled,
      });
    } finally {
      setSavingInstructions(false);
    }
  };

  const handleToggleProjectInstructions = async () => {
    const next = !instructionsEnabled;
    setInstructionsEnabled(next);
    await toggleProjectInstructions(project.id, next);
  };

  const handleClearProjectInstructions = async () => {
    if (savingInstructions) return;
    setSavingInstructions(true);
    try {
      const ok = await clearProjectInstructions(project.id);
      if (ok) {
        setInstructionsDraft('');
        setInstructionsEnabled(false);
      }
    } finally {
      setSavingInstructions(false);
    }
  };

  const handleCreateChapter = async (e) => {
    e.preventDefault();
    if (!newChapterTitle.trim() || creatingChapter) return;
    setCreatingChapter(true);
    try {
      const { chapter } = await createChapterApi(project.id, {
        title: newChapterTitle.trim(),
      });
      setChapters((prev) => [...prev, chapter]);
      setNewChapterTitle('');
      setNewChapterOpen(false);
      setActiveTab('chapters');
      setActiveChapterId(chapter.id);
      showToast(`Chapter "${chapter.title}" created.`, 'success');
    } catch (err) {
      showToast(err?.message || 'Unable to create chapter.', 'warning');
    } finally {
      setCreatingChapter(false);
    }
  };

  const handleMoveChapter = async (index, direction) => {
    const swapIndex = index + direction;
    if (reordering || swapIndex < 0 || swapIndex >= chapters.length) return;

    const nextOrder = [...chapters];
    const [moved] = nextOrder.splice(index, 1);
    nextOrder.splice(swapIndex, 0, moved);
    setChapters(nextOrder);

    setReordering(true);
    try {
      const res = await reorderChaptersApi(
        project.id,
        nextOrder.map((c) => c.id),
      );
      setChapters(res.chapters ?? nextOrder);
    } catch (err) {
      showToast(err?.message || 'Unable to reorder chapters.', 'warning');
      loadProjectChapters();
    } finally {
      setReordering(false);
    }
  };

  const handleConfirmDeleteChapter = async () => {
    if (!deleteChapterTarget) return;
    const target = deleteChapterTarget;
    try {
      await deleteChapterApi(target.id);
      setChapters((prev) => prev.filter((c) => c.id !== target.id));
      if (activeChapterId === target.id) setActiveChapterId(null);
      setDeleteChapterTarget(null);
      showToast('Chapter deleted.');
    } catch (err) {
      showToast(err?.message || 'Unable to delete chapter.', 'warning');
    }
  };

  return (
    <div className="winx-page-container">
      <div className="winx-page-header">
        <div>
          <div className="d-flex align-items-center gap-2 mb-1">
            <span className="winx-tag">{project.category}</span>
            {project.archived && <span className="winx-tag">Archived</span>}
            {project.updatedAt && (
              <span className="winx-list-meta">Updated {project.updatedAt}</span>
            )}
          </div>
          <h2 className="winx-page-title">{project.name}</h2>
          {project.description && <p className="winx-page-subtitle">{project.description}</p>}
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
            disabled={startingChat}
            onClick={handleStartProjectChat}
          >
            <Plus size={15} />
            {startingChat ? 'Starting…' : 'New Chat'}
          </button>
        </div>
      </div>

      {project.archived && (
        <div className="winx-notice mb-4" role="status">
          This project is archived. Its instructions are not applied to AI responses unless you
          restore the project from the Projects page.
        </div>
      )}

      <div className="winx-tabs" role="tablist" aria-label="Project workspace sections">
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            className={`winx-tab ${activeTab === id ? 'is-active' : ''}`}
            onClick={() => {
              setActiveTab(id);
              if (id !== 'chapters') setActiveChapterId(null);
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {activeTab === 'overview' && (
        <div>
          <div className="winx-workspace-summary">
            <span>
              <strong>{chapters.length}</strong> {chapters.length === 1 ? 'chapter' : 'chapters'}
            </span>
            <span>
              <strong>{projectDocuments.length}</strong>{' '}
              {projectDocuments.length === 1 ? 'document' : 'documents'}
            </span>
            <span>
              <strong>{projectConversations.length}</strong>{' '}
              {projectConversations.length === 1 ? 'conversation' : 'conversations'}
            </span>
          </div>

          <section className="winx-settings-section">
            <div className="d-flex align-items-center justify-content-between mb-2">
              <div className="d-flex align-items-center gap-2">
                <h3 className="winx-section-title mb-0">Project Instructions</h3>
                <span className="winx-tag">
                  {project.instructions && project.instructionsEnabled !== false
                    ? 'Active'
                    : 'Inactive'}
                </span>
              </div>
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
              <h3 className="winx-section-title mb-0">Recent Project Conversations</h3>
              <button
                type="button"
                className="winx-btn-link"
                onClick={() => setActiveTab('conversations')}
              >
                View all
              </button>
            </div>
            {projectConversations.length === 0 ? (
              <p className="winx-text-muted mb-0">
                No conversations in this project yet. Click New Chat to start one.
              </p>
            ) : (
              <div className="winx-list">
                {projectConversations.slice(0, 5).map((conv) => (
                  <div key={conv.id} className="winx-list-row">
                    <div className="winx-list-main">
                      <Link to={`/chat/${conv.id}`} className="winx-list-title">
                        {conv.title}
                      </Link>
                      <div className="winx-list-meta">Updated {conv.updatedAt || 'recently'}</div>
                    </div>
                    <Link to={`/chat/${conv.id}`} className="winx-btn winx-btn-ghost winx-btn-sm">
                      Open
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === 'chapters' && (
        <div>
          {activeChapterId ? (
            <ChapterEditor
              chapterId={activeChapterId}
              projectId={project.id}
              onBack={() => setActiveChapterId(null)}
              onSaved={(updatedChapter) => {
                setChapters((prev) =>
                  prev.map((c) => (c.id === updatedChapter.id ? { ...c, ...updatedChapter } : c)),
                );
                showToast('Chapter saved.', 'success');
              }}
            />
          ) : (
            <>
              <div className="winx-toolbar">
                <span className="winx-list-meta">
                  {chapters.length} {chapters.length === 1 ? 'chapter' : 'chapters'} ·{' '}
                  {chapters
                    .reduce((sum, ch) => sum + (ch.word_count ?? 0), 0)
                    .toLocaleString()}{' '}
                  total words
                </span>
                <button
                  type="button"
                  className="winx-btn winx-btn-primary winx-btn-sm"
                  onClick={() => setNewChapterOpen(true)}
                >
                  <Plus size={14} />
                  New Chapter
                </button>
              </div>

              {chaptersLoading ? (
                <div className="winx-typing-line py-4">Loading chapters…</div>
              ) : chaptersError ? (
                <div className="winx-notice" role="alert">
                  <p className="mb-2">{chaptersError}</p>
                  <button
                    type="button"
                    className="winx-btn winx-btn-secondary winx-btn-sm"
                    onClick={loadProjectChapters}
                  >
                    Retry
                  </button>
                </div>
              ) : chapters.length === 0 ? (
                <EmptyState
                  title="No chapters yet"
                  description="Create your first chapter to start drafting and organizing your manuscript."
                  action={
                    <button
                      type="button"
                      className="winx-btn winx-btn-primary"
                      onClick={() => setNewChapterOpen(true)}
                    >
                      New Chapter
                    </button>
                  }
                />
              ) : (
                <div className="winx-list">
                  {chapters.map((chapter, idx) => (
                    <div key={chapter.id} className="winx-list-row">
                      <div className="winx-list-main">
                        <button
                          type="button"
                          className="winx-btn-link winx-list-title text-start"
                          onClick={() => setActiveChapterId(chapter.id)}
                        >
                          Ch. {chapter.chapter_number}: {chapter.title}
                        </button>
                        <div className="winx-list-meta">
                          <span className="text-capitalize">{chapter.status}</span>
                          <span className="winx-meta-dot">·</span>
                          <span className="winx-tabular-nums">
                            {(chapter.word_count ?? 0).toLocaleString()} words
                          </span>
                          <span className="winx-meta-dot">·</span>
                          <span>
                            {chapter.indexing_status === 'completed'
                              ? 'Indexed'
                              : chapter.indexing_status === 'failed'
                                ? 'Index failed'
                                : 'Not indexed'}
                          </span>
                        </div>
                      </div>

                      <div className="d-flex align-items-center gap-1 flex-shrink-0">
                        <button
                          type="button"
                          className="winx-icon-btn winx-icon-btn-sm"
                          disabled={reordering || idx === 0}
                          onClick={() => handleMoveChapter(idx, -1)}
                          title="Move chapter up"
                          aria-label="Move chapter up"
                        >
                          <ArrowUp size={14} />
                        </button>
                        <button
                          type="button"
                          className="winx-icon-btn winx-icon-btn-sm"
                          disabled={reordering || idx === chapters.length - 1}
                          onClick={() => handleMoveChapter(idx, 1)}
                          title="Move chapter down"
                          aria-label="Move chapter down"
                        >
                          <ArrowDown size={14} />
                        </button>
                        <button
                          type="button"
                          className="winx-btn winx-btn-ghost winx-btn-sm"
                          onClick={async () => {
                            try {
                              await reindexSourceApi(chapter.id, 'chapter');
                              showToast(`Chapter "${chapter.title}" indexed.`, 'success');
                              loadProjectChapters();
                            } catch (err) {
                              showToast(err?.message || 'Unable to index chapter.', 'warning');
                            }
                          }}
                        >
                          Index
                        </button>
                        <button
                          type="button"
                          className="winx-btn winx-btn-secondary winx-btn-sm ms-1"
                          onClick={() => setActiveChapterId(chapter.id)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="winx-icon-btn winx-icon-btn-sm winx-icon-btn-danger"
                          onClick={() => setDeleteChapterTarget(chapter)}
                          title="Delete chapter"
                          aria-label="Delete chapter"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {activeTab === 'conversations' && (
        <div>
          {projectConversations.length === 0 ? (
            <EmptyState
              title="No project conversations yet"
              description="Start a conversation scoped to this project's instructions."
              action={
                <button
                  type="button"
                  className="winx-btn winx-btn-primary"
                  disabled={startingChat}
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
                    <div className="winx-list-meta">Updated {conv.updatedAt || 'recently'}</div>
                  </div>
                  <div className="d-flex align-items-center gap-2">
                    <button
                      type="button"
                      className="winx-btn winx-btn-ghost winx-btn-sm"
                      onClick={() => assignConversationToProject(conv.id, null)}
                    >
                      Remove
                    </button>
                    <Link to={`/chat/${conv.id}`} className="winx-btn winx-btn-secondary winx-btn-sm">
                      Open
                    </Link>
                  </div>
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
              description="Upload a manuscript file or create a reference document directly inside this project."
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
                    <th>Status</th>
                    <th>Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {projectDocuments.map((doc) => (
                    <tr key={doc.id}>
                      <td>
                        <button
                          type="button"
                          className="winx-btn-link text-start"
                          onClick={() => setViewingDocId(doc.id)}
                        >
                          {doc.title}
                        </button>
                      </td>
                      <td className="winx-text-secondary">{doc.type}</td>
                      <td className="winx-text-secondary winx-tabular-nums">
                        {doc.wordCount.toLocaleString()}
                      </td>
                      <td className="winx-text-secondary">{doc.processingStatus}</td>
                      <td className="winx-text-muted">{doc.updatedAt}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === 'story' && (
        <StoryWorkspacePanel projectId={project.id} showToast={showToast} />
      )}

      {activeTab === 'memory' && (
        <div>
          <div className="winx-toolbar">
            <span className="winx-list-meta">
              {projectMemories.filter((m) => m.status === 'approved').length} approved ·{' '}
              {projectMemories.filter((m) => m.status === 'candidate').length} pending review
            </span>
            <button
              type="button"
              className="winx-btn winx-btn-primary winx-btn-sm"
              onClick={() => setMemoryModalOpen(true)}
            >
              <Plus size={14} />
              Add Project Memory
            </button>
          </div>

          {projectMemories.length === 0 ? (
            <EmptyState
              title="No project memories yet"
              description="Store character facts, continuity details, or decisions scoped strictly to this project."
              action={
                <button
                  type="button"
                  className="winx-btn winx-btn-primary"
                  onClick={() => setMemoryModalOpen(true)}
                >
                  Add Project Memory
                </button>
              }
            />
          ) : (
            <div className="winx-list">
              {projectMemories.map((mem) => (
                <div key={mem.id} className="winx-list-row">
                  <div className="winx-list-main">
                    <p className="winx-notebook-entry">{mem.content}</p>
                    <div className="winx-list-meta">
                      <span className="text-capitalize">{mem.status}</span>
                      <span className="winx-meta-dot">·</span>
                      <span>{MEMORY_CATEGORY_LABEL_MAP[mem.category] || mem.category}</span>
                      <span className="winx-meta-dot">·</span>
                      <span>Updated {mem.updatedAt}</span>
                    </div>
                  </div>
                  <div className="d-flex align-items-center gap-1 flex-shrink-0">
                    {mem.status === 'candidate' && (
                      <>
                        <button
                          type="button"
                          className="winx-btn winx-btn-primary winx-btn-sm"
                          onClick={() => approveMemory(mem.id)}
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          className="winx-btn winx-btn-ghost winx-btn-sm"
                          onClick={() => rejectMemory(mem.id)}
                        >
                          Reject
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      className="winx-icon-btn winx-icon-btn-sm winx-icon-btn-danger"
                      onClick={() => deleteMemory(mem.id)}
                      title="Delete memory"
                      aria-label="Delete memory"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'instructions' && (
        <form onSubmit={handleSaveInstructions} className="winx-page-container-narrow">
          <div className="d-flex align-items-center justify-content-between gap-3 mb-2">
            <div>
              <h3 className="winx-section-title mb-1">Project Instructions</h3>
              <p className="winx-section-desc mb-0">
                Applied automatically on the server for every AI response inside{' '}
                <strong>{project.name}</strong> when enabled. Takes precedence over conflicting
                global preferences without affecting other projects.
              </p>
            </div>
            <div className="d-flex align-items-center gap-2 flex-shrink-0">
              <span className="winx-list-meta">
                {instructionsEnabled ? 'Active' : 'Disabled'}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={instructionsEnabled}
                className="winx-switch"
                onClick={handleToggleProjectInstructions}
                aria-label="Enable project instructions"
              >
                <span className="winx-switch-thumb" />
              </button>
            </div>
          </div>

          <textarea
            className="winx-textarea mt-3 mb-2"
            rows={8}
            maxLength={16000}
            value={instructionsDraft}
            disabled={savingInstructions}
            onChange={(e) => setInstructionsDraft(e.target.value)}
            placeholder="Define narrative POV, canon constraints, formatting preferences, or domain rules…"
            aria-label="Project instructions"
          />
          <div className="d-flex align-items-center justify-content-between flex-wrap gap-2">
            <span className="winx-list-meta winx-tabular-nums">
              {instructionsDraft.length.toLocaleString()} / 16,000 characters
            </span>
            <div className="d-flex align-items-center gap-2">
              <button
                type="button"
                className="winx-btn winx-btn-ghost"
                disabled={savingInstructions || !instructionsDraft}
                onClick={handleClearProjectInstructions}
              >
                Clear
              </button>
              <button
                type="submit"
                className="winx-btn winx-btn-primary"
                disabled={savingInstructions}
              >
                {savingInstructions ? 'Saving…' : 'Save Instructions'}
              </button>
            </div>
          </div>
        </form>
      )}

      <UploadDocumentModal
        isOpen={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUpload={uploadDocument}
        onCreateText={createDocument}
        projects={projects}
        defaultProjectId={project.id}
      />

      <DocumentViewerModal
        documentId={viewingDocId}
        onClose={() => setViewingDocId(null)}
        onSave={updateDocument}
        onDownload={downloadDocument}
        onReprocess={reprocessDocument}
      />

      <MemoryModal
        isOpen={memoryModalOpen}
        onClose={() => setMemoryModalOpen(false)}
        onSave={addMemory}
        projects={projects}
        defaultProjectId={project.id}
      />

      <Modal
        isOpen={newChapterOpen}
        title="New Chapter"
        onClose={() => !creatingChapter && setNewChapterOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="winx-btn winx-btn-secondary"
              disabled={creatingChapter}
              onClick={() => setNewChapterOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="new-chapter-form"
              className="winx-btn winx-btn-primary"
              disabled={!newChapterTitle.trim() || creatingChapter}
            >
              {creatingChapter ? 'Creating…' : 'Create Chapter'}
            </button>
          </>
        }
      >
        <form id="new-chapter-form" onSubmit={handleCreateChapter}>
          <label htmlFor="new-chapter-title" className="winx-label">
            Chapter title
          </label>
          <input
            id="new-chapter-title"
            type="text"
            className="winx-input"
            placeholder="e.g., Low Tide at Oakhaven"
            value={newChapterTitle}
            maxLength={200}
            disabled={creatingChapter}
            onChange={(e) => setNewChapterTitle(e.target.value)}
            autoFocus
          />
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(deleteChapterTarget)}
        title="Delete Chapter"
        onClose={() => setDeleteChapterTarget(null)}
        footer={
          <>
            <button
              type="button"
              className="winx-btn winx-btn-secondary"
              onClick={() => setDeleteChapterTarget(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="winx-btn winx-btn-primary"
              onClick={handleConfirmDeleteChapter}
            >
              Delete Permanently
            </button>
          </>
        }
      >
        <p className="winx-text-secondary mb-0">
          Delete <strong>{deleteChapterTarget?.title}</strong> permanently? This action cannot be
          undone.
        </p>
      </Modal>
    </div>
  );
}
