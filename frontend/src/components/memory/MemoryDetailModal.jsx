import { useEffect, useState } from 'react';
import { getMemoryHistoryApi, getMemorySourcesApi } from '../../services/api.js';
import Modal from '../common/Modal.jsx';
import { MEMORY_CATEGORY_LABEL_MAP } from './MemoryModal.jsx';

const EVIDENCE_LABELS = {
  user_stated: 'User-stated',
  user_confirmed: 'User-confirmed',
  ai_inference: 'AI inference',
};

export default function MemoryDetailModal({
  memory,
  projectName = '',
  onClose,
  onEdit,
  onDelete,
}) {
  const [sources, setSources] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    if (!memory?.id) {
      setSources([]);
      setHistory([]);
      return undefined;
    }

    setLoading(true);
    Promise.all([
      getMemorySourcesApi(memory.id).catch(() => ({ sources: [] })),
      getMemoryHistoryApi(memory.id).catch(() => ({ history: [] })),
    ]).then(([srcRes, histRes]) => {
      if (!active) return;
      setSources(srcRes?.sources ?? []);
      setHistory(histRes?.history ?? []);
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [memory?.id]);

  if (!memory) return null;

  return (
    <Modal
      isOpen={Boolean(memory)}
      title="Memory Details"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className="winx-btn winx-btn-ghost"
            onClick={() => {
              onClose();
              onDelete(memory);
            }}
          >
            Delete
          </button>
          <button
            type="button"
            className="winx-btn winx-btn-secondary"
            onClick={() => {
              onClose();
              onEdit(memory);
            }}
          >
            Edit
          </button>
          <button type="button" className="winx-btn winx-btn-primary" onClick={onClose}>
            Close
          </button>
        </>
      }
    >
      <div className="d-flex flex-column gap-3">
        <div>
          <p className="winx-notebook-entry mb-2">{memory.content}</p>
          <div className="winx-list-meta">
            <span className="text-capitalize">{memory.status}</span>
            <span className="winx-meta-dot">·</span>
            <span>{memory.scope === 'global' ? 'Global' : projectName || 'Project'}</span>
            <span className="winx-meta-dot">·</span>
            <span>{MEMORY_CATEGORY_LABEL_MAP[memory.category] || memory.category}</span>
            <span className="winx-meta-dot">·</span>
            <span>{EVIDENCE_LABELS[memory.evidenceType] || memory.evidenceType}</span>
            <span className="winx-meta-dot">·</span>
            <span>Importance {memory.importance}/5</span>
          </div>
        </div>

        <div>
          <h4 className="winx-label mb-2">Sources</h4>
          {loading ? (
            <div className="winx-text-muted small">Loading sources…</div>
          ) : sources.length === 0 ? (
            <div className="winx-text-muted small">
              {memory.sourceSummary || 'No source references recorded.'}
            </div>
          ) : (
            <div className="d-flex flex-column gap-2">
              {sources.map((src) => (
                <div key={src.id} className="winx-prose-block">
                  <div className="winx-list-meta mb-1">
                    <span className="text-capitalize">{src.source_type}</span>
                    {src.source_timestamp && (
                      <>
                        <span className="winx-meta-dot">·</span>
                        <span>{new Date(src.source_timestamp).toLocaleString()}</span>
                      </>
                    )}
                  </div>
                  <div className="small">
                    {src.source_excerpt || memory.sourceSummary || 'Manual entry'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <h4 className="winx-label mb-2">History</h4>
          {loading ? (
            <div className="winx-text-muted small">Loading history…</div>
          ) : history.length === 0 ? (
            <div className="winx-text-muted small">No history entries recorded.</div>
          ) : (
            <div className="d-flex flex-column gap-2">
              {history.map((item) => (
                <div key={item.id} className="winx-list-meta">
                  <strong className="text-capitalize">{item.action}</strong>
                  {item.previous_status && item.new_status && item.previous_status !== item.new_status && (
                    <span>
                      {' '}
                      ({item.previous_status} → {item.new_status})
                    </span>
                  )}
                  <span className="winx-meta-dot">·</span>
                  <span>{new Date(item.changed_at).toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
