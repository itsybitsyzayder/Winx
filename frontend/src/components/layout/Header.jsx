import { Link, useLocation, useNavigate } from 'react-router';
import {
  Bell,
  Check,
  ChevronDown,
  ChevronRight,
  LogOut,
  Menu,
  Moon,
  Settings,
  Sliders,
  Sun,
} from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext.jsx';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { useApp } from '../../contexts/AppContext.jsx';
import DropdownMenu from '../common/DropdownMenu.jsx';

export default function Header({ onOpenMobileMenu }) {
  const { theme, toggleTheme } = useTheme();
  const { user, signOut } = useAuth();
  const {
    conversations,
    projects,
    models,
    modelsLoading,
    settings,
    notifications,
    getSelectedModelObj,
    updateSettings,
    markAllNotificationsRead,
    resetWorkspaceState,
    showToast,
  } = useApp();

  const location = useLocation();
  const navigate = useNavigate();

  const ownerEmail = user?.email ?? 'Workspace Owner';
  const ownerInitials = ownerEmail.slice(0, 2).toUpperCase();

  const handleLogout = async () => {
    const { error } = await signOut();
    if (error) {
      showToast('Unable to sign out right now. Please try again.', 'warning');
      return;
    }
    resetWorkspaceState();
    navigate('/login', { replace: true });
  };

  const activeModel = getSelectedModelObj();
  const unreadCount = notifications.filter((n) => !n.read).length;

  const routeInfo = (() => {
    const path = location.pathname;
    if (path === '/') {
      return {
        title: 'New Chat',
        breadcrumbs: [{ label: 'Workspace', to: '/' }, { label: 'New Chat' }],
      };
    }
    if (path.startsWith('/chat/')) {
      const convId = path.replace('/chat/', '');
      const conv = conversations.find((c) => c.id === convId);
      const linkedProj = conv?.projectId
        ? projects.find((p) => p.id === conv.projectId)
        : null;
      return {
        title: conv ? conv.title : 'Conversation',
        breadcrumbs: linkedProj
          ? [
              { label: 'Projects', to: '/projects' },
              { label: linkedProj.name, to: `/projects/${linkedProj.id}` },
              { label: 'Chat' },
            ]
          : [{ label: 'Workspace', to: '/' }, { label: 'Chat' }],
      };
    }
    if (path === '/projects') {
      return {
        title: 'Projects',
        breadcrumbs: [{ label: 'Workspace', to: '/' }, { label: 'Projects' }],
      };
    }
    if (path.startsWith('/projects/')) {
      const projId = path.replace('/projects/', '');
      const proj = projects.find((p) => p.id === projId);
      return {
        title: proj ? proj.name : 'Project Workspace',
        breadcrumbs: [
          { label: 'Projects', to: '/projects' },
          { label: proj ? proj.name : 'Workspace' },
        ],
      };
    }
    if (path === '/library') {
      return {
        title: 'Library',
        breadcrumbs: [{ label: 'Workspace', to: '/' }, { label: 'Library' }],
      };
    }
    if (path === '/memory') {
      return {
        title: 'Memory',
        breadcrumbs: [{ label: 'Workspace', to: '/' }, { label: 'Memory' }],
      };
    }
    if (path === '/personalization') {
      return {
        title: 'Personalization',
        breadcrumbs: [{ label: 'Workspace', to: '/' }, { label: 'Personalization' }],
      };
    }
    if (path === '/settings') {
      return {
        title: 'Settings',
        breadcrumbs: [{ label: 'Workspace', to: '/' }, { label: 'Settings' }],
      };
    }
    return {
      title: 'Winx',
      breadcrumbs: [{ label: 'Workspace', to: '/' }],
    };
  })();

  return (
    <header className="winx-header">
      <div className="winx-header-left">
        <button
          type="button"
          className="winx-icon-btn winx-mobile-menu-btn"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
        >
          <Menu size={18} />
        </button>

        <div className="winx-header-title-group">
          <nav className="winx-breadcrumbs" aria-label="Breadcrumb">
            {routeInfo.breadcrumbs.map((crumb, idx) => (
              <span key={crumb.label} className="d-inline-flex align-items-center gap-1">
                {idx > 0 && <ChevronRight size={11} />}
                {crumb.to ? <Link to={crumb.to}>{crumb.label}</Link> : <span>{crumb.label}</span>}
              </span>
            ))}
          </nav>
          <h1 className="winx-header-title">{routeInfo.title}</h1>
        </div>
      </div>

      <div className="winx-header-right">
        {/* Model Selector */}
        <DropdownMenu
          menuClassName="winx-dropdown-menu-wide"
          trigger={({ toggle }) => (
            <button
              type="button"
              className="winx-model-trigger"
              onClick={toggle}
              aria-label="Select AI model"
            >
              <span className="winx-model-trigger-label">
                {modelsLoading
                  ? 'Loading models…'
                  : activeModel
                    ? activeModel.displayName
                    : 'No model configured'}
              </span>
              <ChevronDown size={14} className="winx-text-muted" />
            </button>
          )}
        >
          {({ close }) => (
            <>
              <div className="winx-dropdown-heading">Available models</div>
              {models.length === 0 ? (
                <div className="px-2 py-2 winx-text-secondary small">
                  No AI providers configured. Set OPENAI_API_KEY or GEMINI_API_KEY in backend/.env.
                </div>
              ) : (
                models.map((model) => {
                  const selected = model.id === settings.selectedModel;
                  const ctxLabel = model.contextWindow
                    ? `${Math.round(model.contextWindow / 1000).toLocaleString()}k context`
                    : 'Standard context';
                  return (
                    <button
                      key={model.id}
                      type="button"
                      className="winx-dropdown-item justify-content-between"
                      onClick={() => {
                        updateSettings({ selectedModel: model.id });
                        showToast(`Model set to ${model.displayName}.`);
                        close();
                      }}
                    >
                      <div>
                        <div>{model.displayName}</div>
                        <div className="winx-text-muted small">
                          {model.providerName} · {ctxLabel}
                        </div>
                      </div>
                      {selected && <Check size={14} />}
                    </button>
                  );
                })
              )}
            </>
          )}
        </DropdownMenu>

        {/* Theme Toggle */}
        <button
          type="button"
          className="winx-icon-btn"
          onClick={toggleTheme}
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        >
          {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
        </button>

        {/* Notifications */}
        <DropdownMenu
          menuClassName="winx-dropdown-menu-notif"
          trigger={({ toggle }) => (
            <button
              type="button"
              className="winx-icon-btn position-relative"
              onClick={toggle}
              aria-label="Open notifications"
              title="Notifications"
            >
              <Bell size={17} />
              {unreadCount > 0 && <span className="winx-notif-dot" />}
            </button>
          )}
        >
          {({ close }) => (
            <div>
              <div className="d-flex align-items-center justify-content-between px-2 py-1">
                <span className="winx-dropdown-heading p-0">Notifications</span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    className="winx-btn-link"
                    onClick={markAllNotificationsRead}
                  >
                    Mark all read
                  </button>
                )}
              </div>
              <div className="winx-dropdown-divider" />
              <div className="d-flex flex-column gap-1">
                {notifications.map((notif) => (
                  <div
                    key={notif.id}
                    className={`winx-notif-item ${notif.read ? '' : 'is-unread'}`}
                  >
                    <div className="d-flex justify-content-between gap-2 mb-1">
                      <strong>{notif.title}</strong>
                      <span className="winx-text-muted">{notif.time}</span>
                    </div>
                    <p className="winx-text-secondary mb-0">{notif.message}</p>
                  </div>
                ))}
              </div>
              <div className="winx-dropdown-divider" />
              <button
                type="button"
                className="winx-dropdown-item justify-content-center"
                onClick={close}
              >
                Close
              </button>
            </div>
          )}
        </DropdownMenu>

        {/* Account Menu */}
        <DropdownMenu
          trigger={({ toggle }) => (
            <button
              type="button"
              className="winx-icon-btn"
              onClick={toggle}
              aria-label="Open account menu"
              title="Account"
            >
              <span className="winx-avatar">{ownerInitials}</span>
            </button>
          )}
        >
          {({ close }) => (
            <>
              <div className="px-2 py-2">
                <div className="winx-profile-name">Workspace Owner</div>
                <div className="winx-profile-sub">{ownerEmail}</div>
              </div>
              <div className="winx-dropdown-divider" />
              <button
                type="button"
                className="winx-dropdown-item"
                onClick={() => {
                  close();
                  navigate('/personalization');
                }}
              >
                <Sliders size={14} />
                Personalization
              </button>
              <button
                type="button"
                className="winx-dropdown-item"
                onClick={() => {
                  close();
                  navigate('/settings');
                }}
              >
                <Settings size={14} />
                Settings
              </button>
              <div className="winx-dropdown-divider" />
              <button
                type="button"
                className="winx-dropdown-item winx-dropdown-item-danger"
                onClick={() => {
                  close();
                  handleLogout();
                }}
              >
                <LogOut size={14} />
                Sign out
              </button>
            </>
          )}
        </DropdownMenu>
      </div>
    </header>
  );
}
