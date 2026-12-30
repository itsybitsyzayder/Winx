import { useEffect, useState } from 'react';
import Modal from '../common/Modal.jsx';

export const MEMORY_CATEGORY_OPTIONS = [
  { id: 'user_preferences', label: 'User Preferences' },
  { id: 'writing_preferences', label: 'Writing Preferences' },
  { id: 'project_information', label: 'Project Information' },
  { id: 'character_information', label: 'Character Information' },
  { id: 'story_continuity', label: 'Story Continuity' },
  { id: 'important_decisions', label: 'Important Decisions' },
  { id: 'recurring_instructions', label: 'Recurring Instructions' },
  { id: 'general_facts', label: 'General Facts' },
];

export const MEMORY_CATEGORY_LABEL_MAP = Object.fromEntries(
  MEMORY_CATEGORY_OPTIONS.map((opt) => [opt.id, opt.label]),
);

export default function MemoryModal({
  isOpen,
  onClose,
  onSave,
  initialMemory = null,
  projects = [],
  defaultProjectId = null,
}) {
  const [content, setContent] = useState('');
  const [category, setCategory] = useState('user_preferences');
  const [scope, setScope] = useState('global');
  const [projectId, setProjectId] = useState('');
  const [importance, setImportance] = useState(3);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setContent(initialMemory?.content || '');
      setCategory(initialMemory?.category || 'user_preferences');
      const initialScope = initialMemory?.scope || (defaultProjectId ? 'project' : 'global');
      setScope(initialScope);
      setProjectId(initialMemory?.projectId || defaultProjectId || projects[0]?.id || '');
      setImportance(initialMemory?.importance ?? 3);
      setSaving(false);
      setError('');
    }
  }, [isOpen, initialMemory, projects, defaultProjectId]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!content.trim()) {
      setError('Memory content cannot be empty.');
      return;
    }
    if (scope === 'project' && !projectId) {
      setError('Please select a project for project-scoped memory.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const result = await onSave({
        content: content.trim(),
        category,
        scope,
        projectId: scope === 'project' ? projectId : null,
        importance: Number(importance),
      });
      if (result !== null) {
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      title={initialMemory ? 'Edit Memory' : 'Add Memory'}
      onClose={() => !saving && onClose()}
      footer={
        <>
          <button
            type="button"
            className="winx-btn winx-btn-secondary"
            disabled={saving}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="submit"
            form="memory-modal-form"
            className="winx-btn winx-btn-primary"
            disabled={saving}
          >
            {saving ? 'Saving…' : initialMemory ? 'Save Changes' : 'Save Memory'}
          </button>
        </>
      }
    >
      <form id="memory-modal-form" onSubmit={handleSubmit} className="d-flex flex-column gap-3">
        <div>
          <label htmlFor="mem-content" className="winx-label">
            Memory fact or preference
          </label>
          <textarea
            id="mem-content"
            className="winx-textarea"
            rows={4}
            maxLength={2000}
            placeholder="Write a concise, durable fact, preference, or continuity note."
            value={content}
            disabled={saving}
            onChange={(e) => {
              setContent(e.target.value);
              if (error) setError('');
            }}
            autoFocus
          />
          {error && <div className="winx-field-error">{error}</div>}
        </div>

        <div className="row g-3">
          <div className="col-sm-6">
            <label htmlFor="mem-category" className="winx-label">
              Category
            </label>
            <select
              id="mem-category"
              className="winx-select"
              value={category}
              disabled={saving}
              onChange={(e) => setCategory(e.target.value)}
            >
              {MEMORY_CATEGORY_OPTIONS.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>

          <div className="col-sm-6">
            <label htmlFor="mem-scope" className="winx-label">
              Scope
            </label>
            <select
              id="mem-scope"
              className="winx-select"
              value={scope}
              disabled={saving}
              onChange={(e) => setScope(e.target.value)}
            >
              <option value="global">Global Memory</option>
              <option value="project" disabled={projects.length === 0}>
                Project Memory
              </option>
            </select>
          </div>
        </div>

        <div className="row g-3">
          {scope === 'project' && projects.length > 0 && (
            <div className="col-sm-7">
              <label htmlFor="mem-project" className="winx-label">
                Linked project
              </label>
              <select
                id="mem-project"
                className="winx-select"
                value={projectId}
                disabled={saving}
                onChange={(e) => setProjectId(e.target.value)}
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className={scope === 'project' && projects.length > 0 ? 'col-sm-5' : 'col-12'}>
            <label htmlFor="mem-importance" className="winx-label">
              Importance ({importance}/5)
            </label>
            <select
              id="mem-importance"
              className="winx-select"
              value={importance}
              disabled={saving}
              onChange={(e) => setImportance(Number(e.target.value))}
            >
              <option value={5}>5 — Critical</option>
              <option value={4}>4 — High</option>
              <option value={3}>3 — Standard</option>
              <option value={2}>2 — Low</option>
              <option value={1}>1 — Minor</option>
            </select>
          </div>
        </div>
      </form>
    </Modal>
  );
}
