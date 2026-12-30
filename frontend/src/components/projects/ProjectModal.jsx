import { useEffect, useState } from 'react';
import Modal from '../common/Modal.jsx';

const CATEGORIES = ['Novel', 'Research', 'Short Fiction', 'Worldbuilding', 'General'];

export default function ProjectModal({ isOpen, onClose, onSave, initialProject = null }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Novel');
  const [instructions, setInstructions] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setName(initialProject?.name || '');
      setDescription(initialProject?.description || '');
      setCategory(initialProject?.category || 'Novel');
      setInstructions(initialProject?.instructions || '');
      setError('');
    }
  }, [isOpen, initialProject]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Project name is required.');
      return;
    }
    onSave({ name, description, category, instructions });
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      title={initialProject ? 'Edit Project' : 'Create New Project'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="winx-btn winx-btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="project-modal-form" className="winx-btn winx-btn-primary">
            {initialProject ? 'Save Changes' : 'Create Project'}
          </button>
        </>
      }
    >
      <form id="project-modal-form" onSubmit={handleSubmit} className="d-flex flex-column gap-3">
        <div>
          <label htmlFor="proj-name" className="winx-label">
            Project name
          </label>
          <input
            id="proj-name"
            type="text"
            className="winx-input"
            placeholder="e.g., The Glass Meridian"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError('');
            }}
            autoFocus
          />
          {error && <div className="winx-field-error">{error}</div>}
        </div>

        <div>
          <label htmlFor="proj-category" className="winx-label">
            Category
          </label>
          <select
            id="proj-category"
            className="winx-select"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="proj-desc" className="winx-label">
            Description
          </label>
          <textarea
            id="proj-desc"
            className="winx-textarea"
            rows={3}
            placeholder="Briefly describe the manuscript, world, or goal of this project."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div>
          <label htmlFor="proj-inst" className="winx-label">
            Project instructions (optional)
          </label>
          <textarea
            id="proj-inst"
            className="winx-textarea"
            rows={3}
            placeholder="Rules, POV guidelines, or tone instructions specific to this project."
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
          />
        </div>
      </form>
    </Modal>
  );
}
