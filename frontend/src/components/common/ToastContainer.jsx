import { X } from 'lucide-react';
import { useApp } from '../../contexts/AppContext.jsx';

export default function ToastContainer() {
  const { toasts, dismissToast } = useApp();

  if (toasts.length === 0) return null;

  return (
    <div className="winx-toast-stack" aria-live="polite" aria-atomic="true">
      {toasts.map((toast) => (
        <div key={toast.id} className="winx-toast" role="status">
          <span className="flex-grow-1">{toast.message}</span>
          <button
            type="button"
            className="winx-icon-btn winx-icon-btn-sm"
            onClick={() => dismissToast(toast.id)}
            aria-label="Dismiss notification"
          >
            <X size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}
