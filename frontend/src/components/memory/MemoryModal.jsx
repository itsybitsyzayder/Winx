import { useEffect, useState } from 'react';
import Modal from '../common/Modal.jsx';

const MEMORY_CATEGORIES = [
  'Writing Style',
  'Preferences',
  'Character Canon',
  'Worldbuilding',
  'General',
];

export default function MemoryModal({
  isOpen,
  onClose,
  onSave,
  initialMemory = null,
  projects = [],
}) {
  const [content, setContent] = useState('');
  const [category, setCategory] = useState('Preferences');
  const [scope, setScope] = useState('global');
  const [projectId, setProjectId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setContent(initialMemory?.content || '');
      setCategory(initialMemory?.category || 'Preferences');
      setScope(initialMemory?.scope || 'global');
      setProjectId(initialMemory?.projectId || projects[0]?.id || '');
      setError('');
    }
  }, [isOpen, initialMemory, projects]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!content.trim()) {
      setError('Memory content cannot be empty.');
      return;
    }
    onSave({
      content,
      category,
      scope,
      projectId: scope === 'project' ? projectId : null,
    });
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      title={initialMemory ? 'Edit Memory Entry' : 'Add Memory Entry'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="winx-btn winx-btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="memory-modal-form" className="winx-btn winx-btn-primary">
            {initialMemory ? 'Save Changes' : 'Add Memory'}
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
            placeholder="Write a clear, concise fact Winx should remember."
            value={content}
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
              onChange={(e) => setCategory(e.target.value)}
            >
              {MEMORY_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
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
              onChange={(e) => setScope(e.target.value)}
            >
              <option value="global">Global Memory</option>
              <option value="project">Project Memory</option>
            </select>
          </div>
        </div>

        {scope === 'project' && projects.length > 0 && (
          <div>
            <label htmlFor="mem-project" className="winx-label">
              Linked project
            </label>
            <select
              id="mem-project"
              className="winx-select"
              value={projectId}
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
      </form>
    </Modal>
  );
}
