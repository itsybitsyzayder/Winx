import { useMemo, useState } from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useApp } from '../contexts/AppContext.jsx';
import EmptyState from '../components/common/EmptyState.jsx';
import MemoryModal from '../components/memory/MemoryModal.jsx';

const CATEGORIES = ['All', 'Writing Style', 'Preferences', 'Character Canon', 'Worldbuilding', 'General'];

export default function MemoryPage() {
  const { memories, projects, addMemory, updateMemory, deleteMemory } = useApp();
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [scopeFilter, setScopeFilter] = useState('all'); // all | global | project
  const [modalOpen, setModalOpen] = useState(false);
  const [editingMemory, setEditingMemory] = useState(null);

  const projectNameById = useMemo(() => {
    const map = {};
    projects.forEach((p) => {
      map[p.id] = p.name;
    });
    return map;
  }, [projects]);

  const filteredMemories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return memories.filter((mem) => {
      if (scopeFilter !== 'all' && mem.scope !== scopeFilter) return false;
      if (categoryFilter !== 'All' && mem.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        mem.content.toLowerCase().includes(q) ||
        mem.category.toLowerCase().includes(q) ||
        mem.source.toLowerCase().includes(q)
      );
    });
  }, [memories, searchQuery, categoryFilter, scopeFilter]);

  const handleOpenCreate = () => {
    setEditingMemory(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (mem) => {
    setEditingMemory(mem);
    setModalOpen(true);
  };

  const handleSave = (data) => {
    if (editingMemory) {
      updateMemory(editingMemory.id, data);
    } else {
      addMemory(data);
    }
  };

  return (
    <div className="winx-page-container winx-page-container-narrow">
      <div className="winx-page-header">
        <div>
          <h2 className="winx-page-title">Memory</h2>
          <p className="winx-page-subtitle">
            Personal notes and canon facts Winx keeps across sessions. Automatic memory proposals
            and database persistence arrive in Phase 8.
          </p>
        </div>

        <button type="button" className="winx-btn winx-btn-primary" onClick={handleOpenCreate}>
          <Plus size={15} />
          Add Note
        </button>
      </div>

      <div className="winx-toolbar">
        <div className="winx-search-box">
          <Search size={15} />
          <input
            type="search"
            className="winx-input"
            placeholder="Search notes…"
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
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'All' ? 'All categories' : cat}
              </option>
            ))}
          </select>
        </div>
      </div>

      {filteredMemories.length === 0 ? (
        <EmptyState
          title={
            searchQuery || categoryFilter !== 'All' || scopeFilter !== 'all'
              ? 'No matching notes'
              : 'No memory notes yet'
          }
          description="Add a preference, writing rule, or canon fact to keep it organized here."
          action={
            <button type="button" className="winx-btn winx-btn-primary" onClick={handleOpenCreate}>
              Add Note
            </button>
          }
        />
      ) : (
        <div className="winx-list">
          {filteredMemories.map((mem) => (
            <div key={mem.id} className="winx-list-row">
              <div className="winx-list-main">
                <p className="winx-notebook-entry">{mem.content}</p>
                <div className="winx-list-meta">
                  <span>
                    {mem.scope === 'global'
                      ? 'Global'
                      : projectNameById[mem.projectId] || 'Project'}
                  </span>
                  <span className="winx-meta-dot">·</span>
                  <span>{mem.category}</span>
                  <span className="winx-meta-dot">·</span>
                  <span>{mem.source}</span>
                  <span className="winx-meta-dot">·</span>
                  <span>Updated {mem.updatedAt}</span>
                </div>
              </div>

              <div className="d-flex align-items-center gap-1 flex-shrink-0">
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

      <MemoryModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSave={handleSave}
        initialMemory={editingMemory}
        projects={projects}
      />
    </div>
  );
}
