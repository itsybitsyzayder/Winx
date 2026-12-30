import { useMemo, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router';
import {
  Archive,
  BookOpen,
  Brain,
  FolderKanban,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Search,
  Settings,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext.jsx';
import WinxLogo from '../common/WinxLogo.jsx';
import DropdownMenu from '../common/DropdownMenu.jsx';
import Modal from '../common/Modal.jsx';

const PRIMARY_NAV = [
  { to: '/projects', label: 'Projects', icon: FolderKanban },
  { to: '/library', label: 'Library', icon: BookOpen },
  { to: '/memory', label: 'Memory', icon: Brain },
  { to: '/personalization', label: 'Personalization', icon: Sliders },
];

export default function Sidebar({
  collapsed,
  mobileOpen,
  onToggleCollapse,
  onCloseMobile,
}) {
  const {
    conversations,
    renameConversation,
    toggleArchiveConversation,
    deleteConversation,
  } = useApp();
  const navigate = useNavigate();
  const location = useLocation();

  const [searchQuery, setSearchQuery] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [renameTarget, setRenameTarget] = useState(null);
  const [renameInput, setRenameInput] = useState('');

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return conversations.filter((conv) => {
      if (!showArchived && conv.archived) return false;
      if (showArchived && !conv.archived) return false;
      if (!q) return true;
      return conv.title.toLowerCase().includes(q);
    });
  }, [conversations, searchQuery, showArchived]);

  const archivedCount = useMemo(
    () => conversations.filter((c) => c.archived).length,
    [conversations],
  );

  const openRenameModal = (conv) => {
    setRenameTarget(conv);
    setRenameInput(conv.title);
  };

  const handleRenameSubmit = (e) => {
    e.preventDefault();
    if (!renameTarget || !renameInput.trim()) return;
    renameConversation(renameTarget.id, renameInput);
    setRenameTarget(null);
  };

  const handleDelete = (conv) => {
    const isViewing = location.pathname === `/chat/${conv.id}`;
    deleteConversation(conv.id);
    if (isViewing) {
      navigate('/');
    }
  };

  const handleNewChat = () => {
    navigate('/');
    onCloseMobile();
  };

  return (
    <>
      <aside
        className={`winx-sidebar ${collapsed ? 'is-collapsed' : ''} ${
          mobileOpen ? 'is-mobile-open' : ''
        }`}
        aria-label="Primary navigation"
      >
        <div className="winx-sidebar-top">
          {!collapsed && (
            <Link to="/" className="winx-brand-link" onClick={onCloseMobile}>
              <WinxLogo size={24} showWordmark />
            </Link>
          )}

          <button
            type="button"
            className="winx-icon-btn winx-desktop-collapse-btn"
            onClick={onToggleCollapse}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          </button>

          <button
            type="button"
            className="winx-icon-btn winx-mobile-menu-btn"
            onClick={onCloseMobile}
            aria-label="Close navigation drawer"
          >
            <X size={17} />
          </button>
        </div>

        <div className="winx-sidebar-actions">
          <button
            type="button"
            className="winx-btn winx-new-chat-btn"
            onClick={handleNewChat}
            title="New Chat"
          >
            <Plus size={16} />
            {!collapsed && <span>New Chat</span>}
          </button>

          {!collapsed && (
            <div className="winx-search-box winx-sidebar-search">
              <Search size={14} />
              <input
                type="search"
                className="winx-input"
                placeholder="Search conversations…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search conversations"
              />
            </div>
          )}
        </div>

        <div className="winx-sidebar-scroll">
          <ul className="winx-nav-list">
            {PRIMARY_NAV.map(({ to, label, icon: Icon }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  onClick={onCloseMobile}
                  title={collapsed ? label : undefined}
                  className={({ isActive }) => `winx-nav-item ${isActive ? 'is-active' : ''}`}
                >
                  <Icon size={16} />
                  {!collapsed && <span>{label}</span>}
                </NavLink>
              </li>
            ))}
          </ul>

          {!collapsed && (
            <>
              <div className="winx-nav-section-header">
                <span className="winx-nav-section-label">
                  {showArchived ? 'Archived' : 'Recent'}
                </span>
                {archivedCount > 0 && (
                  <button
                    type="button"
                    className="winx-btn-link"
                    onClick={() => setShowArchived((prev) => !prev)}
                  >
                    {showArchived ? 'Active' : `Archived (${archivedCount})`}
                  </button>
                )}
              </div>

              {filteredConversations.length === 0 ? (
                <p className="winx-sidebar-empty">
                  {searchQuery
                    ? 'No matching conversations.'
                    : showArchived
                      ? 'No archived conversations.'
                      : 'No conversations yet.'}
                </p>
              ) : (
                <ul className="winx-nav-list">
                  {filteredConversations.map((conv) => {
                    const isActive = location.pathname === `/chat/${conv.id}`;
                    return (
                      <li
                        key={conv.id}
                        className={`winx-conv-row ${isActive ? 'is-active' : ''}`}
                      >
                        <Link
                          to={`/chat/${conv.id}`}
                          className="winx-conv-link"
                          onClick={onCloseMobile}
                          title={conv.title}
                        >
                          {conv.title}
                        </Link>

                        <DropdownMenu
                          trigger={({ toggle }) => (
                            <button
                              type="button"
                              className="winx-icon-btn winx-icon-btn-sm winx-conv-menu-trigger"
                              onClick={toggle}
                              aria-label={`Actions for ${conv.title}`}
                            >
                              <MoreHorizontal size={14} />
                            </button>
                          )}
                        >
                          {({ close }) => (
                            <>
                              <button
                                type="button"
                                className="winx-dropdown-item"
                                onClick={() => {
                                  close();
                                  openRenameModal(conv);
                                }}
                              >
                                <Pencil size={14} />
                                Rename
                              </button>
                              <button
                                type="button"
                                className="winx-dropdown-item"
                                onClick={() => {
                                  close();
                                  toggleArchiveConversation(conv.id);
                                }}
                              >
                                <Archive size={14} />
                                {conv.archived ? 'Restore' : 'Archive'}
                              </button>
                              <div className="winx-dropdown-divider" />
                              <button
                                type="button"
                                className="winx-dropdown-item winx-dropdown-item-danger"
                                onClick={() => {
                                  close();
                                  handleDelete(conv);
                                }}
                              >
                                <Trash2 size={14} />
                                Delete
                              </button>
                            </>
                          )}
                        </DropdownMenu>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </div>

        <div className="winx-sidebar-footer">
          <NavLink
            to="/settings"
            onClick={onCloseMobile}
            title={collapsed ? 'Settings' : undefined}
            className={({ isActive }) => `winx-nav-item ${isActive ? 'is-active' : ''}`}
          >
            <Settings size={16} />
            {!collapsed && <span>Settings</span>}
          </NavLink>

          <Link
            to="/settings"
            onClick={onCloseMobile}
            className="winx-profile-card"
            title={collapsed ? 'Workspace Owner' : undefined}
          >
            <span className="winx-avatar">WO</span>
            {!collapsed && (
              <div className="min-w-0">
                <div className="winx-profile-name">Workspace Owner</div>
                <div className="winx-profile-sub">Private Edition</div>
              </div>
            )}
          </Link>
        </div>
      </aside>

      <Modal
        isOpen={Boolean(renameTarget)}
        title="Rename Conversation"
        onClose={() => setRenameTarget(null)}
        footer={
          <>
            <button
              type="button"
              className="winx-btn winx-btn-secondary"
              onClick={() => setRenameTarget(null)}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="rename-conv-form"
              className="winx-btn winx-btn-primary"
              disabled={!renameInput.trim()}
            >
              Save
            </button>
          </>
        }
      >
        <form id="rename-conv-form" onSubmit={handleRenameSubmit}>
          <label htmlFor="rename-conv-input" className="winx-label">
            Conversation title
          </label>
          <input
            id="rename-conv-input"
            type="text"
            className="winx-input"
            value={renameInput}
            onChange={(e) => setRenameInput(e.target.value)}
            autoFocus
          />
        </form>
      </Modal>
    </>
  );
}
