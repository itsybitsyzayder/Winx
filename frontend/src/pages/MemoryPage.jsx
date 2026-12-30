import { useMemo, useState } from 'react';
import { Check, Eye, Pencil, Plus, Search, Sparkles, Trash2, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext.jsx';
import EmptyState from '../components/common/EmptyState.jsx';
import Modal from '../components/common/Modal.jsx';
import MemoryModal, {
  MEMORY_CATEGORY_LABEL_MAP,
  MEMORY_CATEGORY_OPTIONS,
} from '../components/memory/MemoryModal.jsx';
import MemoryDetailModal from '../components/memory/MemoryDetailModal.jsx';

const EVIDENCE_LABELS = {
  user_stated: 'User-stated',
  user_confirmed: 'User-confirmed',
  ai_inference: 'AI inference',
};

export default function MemoryPage() {
  const {
    memories,
    memoriesLoading,
    memoriesError,
    refreshMemories,
    projects,
    conversations,
    addMemory,
    updateMemory,
    approveMemory,
    rejectMemory,
    deleteMemory,
    extractMemoriesFromConversation,
  } = useApp();

  const [statusTab, setStatusTab] = useState('approved'); // approved | candidate | rejected
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [scopeFilter, setScopeFilter] = useState('all'); // all | global | project
  const [modalOpen, setModalOpen] = useState(false);
  const [editingMemory, setEditingMemory] = useState(null);
  const [detailMemory, setDetailMemory] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  // Extract from conversation modal
  const [extractOpen, setExtractOpen] = useState(false);
  const [selectedConvId, setSelectedConvId] = useState('');
  const [extracting, setExtracting] = useState(false);

  const projectNameById = useMemo(() => {
    const map = {};
    projects.forEach((p) => {
      map[p.id] = p.name;
    });
    return map;
  }, [projects]);

  const counts = useMemo(() => {
    let approved = 0;
    let candidate = 0;
    let rejected = 0;
    for (const m of memories) {
      if (m.status === 'approved') approved += 1;
      else if (m.status === 'candidate') candidate += 1;
      else if (m.status === 'rejected') rejected += 1;
    }
    return { approved, candidate, rejected };
  }, [memories]);

  const filteredMemories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return memories.filter((mem) => {
      if (mem.status !== statusTab) return false;
      if (scopeFilter !== 'all' && mem.scope !== scopeFilter) return false;
      if (categoryFilter !== 'all' && mem.category !== categoryFilter) return false;
      if (!q) return true;
      const catLabel = (MEMORY_CATEGORY_LABEL_MAP[mem.category] || mem.category).toLowerCase();
      return (
        mem.content.toLowerCase().includes(q) ||
        catLabel.includes(q) ||
        (mem.sourceSummary || '').toLowerCase().includes(q)
      );
    });
  }, [memories, statusTab, searchQuery, categoryFilter, scopeFilter]);

  const handleOpenCreate = () => {
    setEditingMemory(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (mem) => {
    setEditingMemory(mem);
    setModalOpen(true);
  };

  const handleSave = async (data) => {
    if (editingMemory) {
      return updateMemory(editingMemory.id, data);
    }
    return addMemory(data);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await deleteMemory(deleteTarget.id);
    setDeleteTarget(null);
  };

  const handleRunExtraction = async (e) => {
    e.preventDefault();
    const targetId = selectedConvId || conversations[0]?.id;
    if (!targetId || extracting) return;
    setExtracting(true);
    try {
      const res = await extractMemoriesFromConversation(targetId);
      if (res) {
        setExtractOpen(false);
        if (res.created?.length > 0) {
          setStatusTab('candidate');
        }
      }
    } finally {
      setExtracting(false);
    }
  };

  return (
    <div className="winx-page-container winx-page-container-narrow">
      <div className="winx-page-header">
        <div>
          <h2 className="winx-page-title">Memory</h2>
          <p className="winx-page-subtitle">
            Durable preferences, continuity notes, and decisions stored across sessions. Only
            approved memories are retrieved during chat.
          </p>
        </div>

        <div className="d-flex align-items-center gap-2 flex-wrap">
          <button
            type="button"
            className="winx-btn winx-btn-secondary"
            disabled={conversations.length === 0}
            onClick={() => {
              setSelectedConvId(conversations[0]?.id || '');
              setExtractOpen(true);
            }}
          >
            <Sparkles size={14} />
            Extract
          </button>
          <button type="button" className="winx-btn winx-btn-primary" onClick={handleOpenCreate}>
            <Plus size={15} />
            Add Memory
          </button>
        </div>
      </div>

      <div className="winx-tabs mb-3" role="tablist" aria-label="Memory status views">
        <button
          type="button"
          role="tab"
          aria-selected={statusTab === 'approved'}
          className={`winx-tab ${statusTab === 'approved' ? 'is-active' : ''}`}
          onClick={() => setStatusTab('approved')}
        >
          Approved ({counts.approved})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={statusTab === 'candidate'}
          className={`winx-tab ${statusTab === 'candidate' ? 'is-active' : ''}`}
          onClick={() => setStatusTab('candidate')}
        >
          Candidates ({counts.candidate})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={statusTab === 'rejected'}
          className={`winx-tab ${statusTab === 'rejected' ? 'is-active' : ''}`}
          onClick={() => setStatusTab('rejected')}
        >
          Rejected ({counts.rejected})
        </button>
      </div>

      <div className="winx-toolbar">
        <div className="winx-search-box">
          <Search size={15} />
          <input
            type="search"
            className="winx-input"
            placeholder="Search memories…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Search memories"
          />
        </div>

        <div className="d-flex align-items-center gap-2 flex-wrap">
          <div className="winx-segmented" role="group" aria-label="Memory scope filter">
            {[
              { id: 'all', label: 'All' },
              { id: 'global', label: 'Global' },
              { id: 'project', label: 'Project' },
            ].map((s) => (
              <button
                key={s.id}
                type="button"
                className={`winx-segmented-btn ${scopeFilter === s.id ? 'is-active' : ''}`}
                onClick={() => setScopeFilter(s.id)}
              >
                {s.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by memory category"
            className="winx-select winx-select-inline"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="all">All categories</option>
            {MEMORY_CATEGORY_OPTIONS.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {memoriesError && (
        <div className="winx-notice mb-3" role="alert">
          <p className="mb-2">{memoriesError}</p>
          <button
            type="button"
            className="winx-btn winx-btn-secondary winx-btn-sm"
            onClick={refreshMemories}
          >
            Retry
          </button>
        </div>
      )}

      {memoriesLoading ? (
        <div className="winx-typing-line py-4">Loading memories…</div>
      ) : filteredMemories.length === 0 ? (
        <EmptyState
          title={
            searchQuery || categoryFilter !== 'all' || scopeFilter !== 'all'
              ? 'No matching memories'
              : statusTab === 'candidate'
                ? 'No pending candidates'
                : statusTab === 'rejected'
                  ? 'No rejected memories'
                  : 'No approved memories yet'
          }
          description={
            statusTab === 'candidate'
              ? 'Extract memory candidates from a completed conversation to review them here.'
              : 'Add a preference, writing rule, or continuity note to keep it organized here.'
          }
          action={
            statusTab === 'approved' ? (
              <button type="button" className="winx-btn winx-btn-primary" onClick={handleOpenCreate}>
                Add Memory
              </button>
            ) : null
          }
        />
      ) : (
        <div className="winx-list">
          {filteredMemories.map((mem) => {
            const conflict = mem.metadata?.conflictWarning || null;
            const duplicate = mem.metadata?.duplicateWarning || null;
            return (
              <div key={mem.id} className="winx-list-row align-items-start">
                <div className="winx-list-main">
                  <p className="winx-notebook-entry">{mem.content}</p>
                  <div className="winx-list-meta">
                    <span>
                      {mem.scope === 'global'
                        ? 'Global'
                        : projectNameById[mem.projectId] || 'Project'}
                    </span>
                    <span className="winx-meta-dot">·</span>
                    <span>{MEMORY_CATEGORY_LABEL_MAP[mem.category] || mem.category}</span>
                    <span className="winx-meta-dot">·</span>
                    <span>
                      {EVIDENCE_LABELS[mem.evidenceType] || mem.evidenceType}
                      {mem.status === 'candidate'
                        ? ` (${Math.round((mem.confidence ?? 0.8) * 100)}%)`
                        : ''}
                    </span>
                    <span className="winx-meta-dot">·</span>
                    <span>{mem.sourceSummary}</span>
                    <span className="winx-meta-dot">·</span>
                    <span>Updated {mem.updatedAt}</span>
                  </div>

                  {mem.status === 'candidate' && conflict && (
                    <div className="winx-notice mt-2" role="status">
                      <div className="small">
                        <strong>Possible conflict:</strong> {conflict.reason}
                      </div>
                      <div className="small winx-text-muted mt-1">
                        Existing memory: &ldquo;{conflict.conflictingContent}&rdquo;
                      </div>
                    </div>
                  )}

                  {mem.status === 'candidate' && !conflict && duplicate && (
                    <div className="winx-notice mt-2" role="status">
                      <div className="small">
                        <strong>Similar memory exists:</strong> &ldquo;{duplicate.matchedContent}
                        &rdquo;
                      </div>
                    </div>
                  )}
                </div>

                <div className="d-flex align-items-center gap-1 flex-shrink-0">
                  {mem.status === 'candidate' && (
                    <>
                      <button
                        type="button"
                        className="winx-btn winx-btn-primary winx-btn-sm"
                        onClick={() => approveMemory(mem.id)}
                        title="Approve candidate"
                      >
                        <Check size={13} />
                        Approve
                      </button>
                      {conflict?.conflictingMemoryId && (
                        <button
                          type="button"
                          className="winx-btn winx-btn-secondary winx-btn-sm"
                          onClick={() =>
                            approveMemory(mem.id, {
                              supersedeMemoryId: conflict.conflictingMemoryId,
                            })
                          }
                          title="Approve and supersede existing memory"
                        >
                          Supersede
                        </button>
                      )}
                      <button
                        type="button"
                        className="winx-icon-btn winx-icon-btn-sm"
                        onClick={() => rejectMemory(mem.id)}
                        title="Reject candidate"
                        aria-label="Reject candidate"
                      >
                        <X size={14} />
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    className="winx-icon-btn winx-icon-btn-sm"
                    onClick={() => setDetailMemory(mem)}
                    title="Inspect sources and history"
                    aria-label="Inspect sources and history"
                  >
                    <Eye size={14} />
                  </button>
                  <button
                    type="button"
                    className="winx-icon-btn winx-icon-btn-sm"
                    onClick={() => handleOpenEdit(mem)}
                    title="Edit memory"
                    aria-label="Edit memory"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    type="button"
                    className="winx-icon-btn winx-icon-btn-sm winx-icon-btn-danger"
                    onClick={() => setDeleteTarget(mem)}
                    title="Delete memory"
                    aria-label="Delete memory"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <MemoryModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSave={handleSave}
        initialMemory={editingMemory}
        projects={projects}
      />

      <MemoryDetailModal
        memory={detailMemory}
        projectName={detailMemory?.projectId ? projectNameById[detailMemory.projectId] : ''}
        onClose={() => setDetailMemory(null)}
        onEdit={handleOpenEdit}
        onDelete={setDeleteTarget}
      />

      <Modal
        isOpen={extractOpen}
        title="Extract Memory Candidates"
        onClose={() => !extracting && setExtractOpen(false)}
        footer={
          <>
            <button
              type="button"
              className="winx-btn winx-btn-secondary"
              disabled={extracting}
              onClick={() => setExtractOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="extract-memory-form"
              className="winx-btn winx-btn-primary"
              disabled={extracting || !selectedConvId}
            >
              {extracting ? 'Extracting…' : 'Run Extraction'}
            </button>
          </>
        }
      >
        <form id="extract-memory-form" onSubmit={handleRunExtraction}>
          <p className="winx-text-secondary small mb-3">
            Winx will review new messages in the selected conversation and propose durable memory
            candidates. Nothing is approved automatically.
          </p>
          <label htmlFor="extract-conv-select" className="winx-label">
            Conversation
          </label>
          <select
            id="extract-conv-select"
            className="winx-select"
            value={selectedConvId}
            disabled={extracting}
            onChange={(e) => setSelectedConvId(e.target.value)}
          >
            {conversations.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(deleteTarget)}
        title="Delete Memory Permanently"
        onClose={() => setDeleteTarget(null)}
        footer={
          <>
            <button
              type="button"
              className="winx-btn winx-btn-secondary"
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="winx-btn winx-btn-primary"
              onClick={handleConfirmDelete}
            >
              Delete Permanently
            </button>
          </>
        }
      >
        <p className="winx-text-secondary mb-0">
          Permanently delete this memory along with its source references and history? This cannot
          be undone.
        </p>
      </Modal>
    </div>
  );
}
