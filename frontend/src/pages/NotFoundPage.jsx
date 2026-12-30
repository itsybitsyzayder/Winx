import { Link } from 'react-router';
import EmptyState from '../components/common/EmptyState.jsx';

export default function NotFoundPage() {
  return (
    <div className="winx-page-container winx-page-container-narrow">
      <EmptyState
        title="Page not found"
        description="The page you requested does not exist in this workspace."
        action={
          <Link to="/" className="winx-btn winx-btn-primary">
            Back to New Chat
          </Link>
        }
      />
    </div>
  );
}
