import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '../../contexts/AuthContext.jsx';

export default function ProtectedRoute({ children }) {
  const { user, session, loading, isSupabaseConfigured, supabaseConfigError } = useAuth();
  const location = useLocation();

  if (!isSupabaseConfigured) {
    return (
      <div className="winx-login-shell">
        <div className="winx-login-card">
          <h1 className="h5 mb-2">Authentication Not Configured</h1>
          <p className="winx-text-secondary small mb-0">{supabaseConfigError}</p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="winx-login-shell" aria-busy="true" aria-live="polite">
        <div className="winx-typing-line">Restoring session…</div>
      </div>
    );
  }

  if (!session || !user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return children ?? <Outlet />;
}
