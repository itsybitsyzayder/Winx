import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router';
import {
  Archive,
  BookOpen,
  Brain,
  FolderInput,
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
import { useAuth } from '../../contexts/AuthContext.jsx';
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
    conversationsLoading,
    conversationsError,
    refreshConversations,
    searchConversations,
    assignConversationToProject,
    projects,
    renameConversation,
    toggleArchiveConversation,
    deleteConversation,
  } = useApp();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const ownerEmail = user?.email ?? 'Private Edition';
  const ownerInitials = (user?.email ?? 'WO').slice(0, 2).toUpperCase();

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');

  const [showArchived, setShowArchived] = useState(false);
  const [renameTarget, setRenameTarget] = useState(null);
  const [renameInput, setRenameInput] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [moveTarget, setMoveTarget] = useState(null);
  const [moveProjectId, setMoveProjectId] = useState('');
  const [busyActionId, setBusyActionId] = useState(null);

  const activeProjects = useMemo(() => projects.filter((p) => !p.archived), [projects]);

  // Debounced backend keyword search across titles and message content
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResults([]);
      setSearching(false);
      setSearchError('');
      return undefined;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      setSearchError('');
      try {
        const results = await searchConversations(trimmed, { signal: controller.signal });
        if (!controller.signal.aborted) {
          setSearchResults(results);
        }
      } catch (err) {
        if (!controller.signal.aborted && err?.name !== 'AbortError') {
          setSearchError(err?.message || 'Search failed.');
        }
      } finally {
        if (!controller.signal.aborted) {
          setSearching(false);
        }
      }
    }, 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, searchConversations]);

  const isSearching = searchQuery.trim().length > 0;

  const visibleConversations = useMemo(() => {
    if (isSearching) return searchResults;
    return conversations.filter((conv) => (showArchived ? conv.archived : !conv.archived));
  }, [conversations, isSearching, searchResults, showArchived]);

  const archivedCount = useMemo(
    () => conversations.filter((c) => c.archived).length,
    [conversations],
  );

  const openRenameModal = (conv) => {
    setRenameTarget(conv);
    setRenameInput(conv.title);
  };

  const handleRenameSubmit = async (e) => {
    e.preventDefault();
    if (!renameTarget || !renameInput.trim() || busyActionId) return;
    setBusyActionId(renameTarget.id);
    try {
      const ok = await renameConversation(renameTarget.id, renameInput);
      if (ok) setRenameTarget(null);
    } finally {
      setBusyActionId(null);
    }
  };

  const handleToggleArchive = async (conv) => {
    if (busyActionId) return;
    setBusyActionId(conv.id);
    try {
      await toggleArchiveConversation(conv.id);
    } finally {
      setBusyActionId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || busyActionId) return;
    const target = deleteTarget;
    setBusyActionId(target.id);
    try {
      const isViewing = location.pathname === `/chat/${target.id}`;
      const ok = await deleteConversation(target.id);
      if (ok) {
        setDeleteTarget(null);
        if (isViewing) {
          navigate('/');
        }
      }
    } finally {
      setBusyActionId(null);
    }
  };

  const openMoveModal = (conv) => {
    setMoveTarget(conv);
    setMoveProjectId(conv.projectId || '');
  };

  const handleMoveSubmit = async (e) => {
    e.preventDefault();
    if (!moveTarget || busyActionId) return;
    setBusyActionId(moveTarget.id);
    try {
      const ok = await assignConversationToProject(moveTarget.id, moveProjectId || null);
      if (ok) setMoveTarget(null);
    } finally {
      setBusyActionId(null);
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
                placeholder="Search history…"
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

          {!collapsed && activeProjects.length > 0 && (
            <>
              <div className="winx-nav-section-header">
                <span className="winx-nav-section-label">Projects</span>
              </div>
              <ul className="winx-nav-list">
                {activeProjects.slice(0, 6).map((proj) => {
                  const isActive = location.pathname === `/projects/${proj.id}`;
                  return (
                    <li
                      key={proj.id}
                      className={`winx-conv-row ${isActive ? 'is-active' : ''}`}
                    >
                      <Link
                        to={`/projects/${proj.id}`}
                        className="winx-conv-link"
                        onClick={onCloseMobile}
                        title={proj.name}
                      >
                        {proj.name}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          {!collapsed && (
            <>
              <div className="winx-nav-section-header">
                <span className="winx-nav-section-label">
                  {isSearching ? 'Search Results' : showArchived ? 'Archived' : 'Recent'}
                </span>
                {!isSearching && archivedCount > 0 && (
                  <button
                    type="button"
                    className="winx-btn-link"
                    onClick={() => setShowArchived((prev) => !prev)}
                  >
                    {showArchived ? 'Active' : `Archived (${archivedCount})`}
                  </button>
                )}
              </div>

              {isSearching && searching ? (
                <p className="winx-sidebar-empty">Searching…</p>
              ) : isSearching && searchError ? (
                <p className="winx-sidebar-empty">{searchError}</p>
              ) : !isSearching && conversationsLoading && conversations.length === 0 ? (
                <p className="winx-sidebar-empty">Loading conversations…</p>
              ) : !isSearching && conversationsError && conversations.length === 0 ? (
                <div className="px-2 py-1">
                  <p className="winx-sidebar-empty px-0 mb-1">{conversationsError}</p>
                  <button
                    type="button"
                    className="winx-btn-link"
                    onClick={refreshConversations}
                  >
                    Retry
                  </button>
                </div>
              ) : visibleConversations.length === 0 ? (
                <p className="winx-sidebar-empty">
                  {isSearching
                    ? 'No matching conversations.'
                    : showArchived
                      ? 'No archived conversations.'
                      : 'No conversations yet.'}
                </p>
              ) : (
                <ul className="winx-nav-list">
                  {visibleConversations.map((conv) => {
                    const isActive = location.pathname === `/chat/${conv.id}`;
                    const isRowBusy = busyActionId === conv.id;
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
                              disabled={isRowBusy}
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
                                disabled={isRowBusy}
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
                                disabled={isRowBusy}
                                onClick={() => {
                                  close();
                                  openMoveModal(conv);
                                }}
                              >
                                <FolderInput size={14} />
                                {conv.projectId ? 'Move project…' : 'Add to project…'}
                              </button>
                              <button
                                type="button"
                                className="winx-dropdown-item"
                                disabled={isRowBusy}
                                onClick={() => {
                                  close();
                                  handleToggleArchive(conv);
                                }}
                              >
                                <Archive size={14} />
                                {conv.archived ? 'Unarchive' : 'Archive'}
                              </button>
                              <div className="winx-dropdown-divider" />
                              <button
                                type="button"
                                className="winx-dropdown-item winx-dropdown-item-danger"
                                disabled={isRowBusy}
                                onClick={() => {
                                  close();
                                  setDeleteTarget(conv);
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
            <span className="winx-avatar">{ownerInitials}</span>
            {!collapsed && (
              <div className="min-w-0">
                <div className="winx-profile-name">Workspace Owner</div>
                <div className="winx-profile-sub">{ownerEmail}</div>
              </div>
            )}
          </Link>
        </div>
      </aside>

      <Modal
        isOpen={Boolean(renameTarget)}
        title="Rename Conversation"
        onClose={() => !busyActionId && setRenameTarget(null)}
        footer={
          <>
            <button
              type="button"
              className="winx-btn winx-btn-secondary"
              disabled={Boolean(busyActionId)}
              onClick={() => setRenameTarget(null)}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="rename-conv-form"
              className="winx-btn winx-btn-primary"
              disabled={!renameInput.trim() || Boolean(busyActionId)}
            >
              {busyActionId ? 'Saving…' : 'Save'}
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
            maxLength={120}
            disabled={Boolean(busyActionId)}
            onChange={(e) => setRenameInput(e.target.value)}
            autoFocus
          />
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(deleteTarget)}
        title="Delete Conversation"
        onClose={() => !busyActionId && setDeleteTarget(null)}
        footer={
          <>
            <button
              type="button"
              className="winx-btn winx-btn-secondary"
              disabled={Boolean(busyActionId)}
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="winx-btn winx-btn-primary"
              disabled={Boolean(busyActionId)}
              onClick={handleConfirmDelete}
            >
              {busyActionId ? 'Deleting…' : 'Delete Permanently'}
            </button>
          </>
        }
      >
        <p className="winx-text-secondary mb-0">
          Delete <strong>{deleteTarget?.title}</strong> and all of its messages? This action cannot
          be undone.
        </p>
      </Modal>

      <Modal
        isOpen={Boolean(moveTarget)}
        title="Assign Project"
        onClose={() => !busyActionId && setMoveTarget(null)}
        footer={
          <>
            <button
              type="button"
              className="winx-btn winx-btn-secondary"
              disabled={Boolean(busyActionId)}
              onClick={() => setMoveTarget(null)}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="move-conv-form"
              className="winx-btn winx-btn-primary"
              disabled={Boolean(busyActionId)}
            >
              {busyActionId ? 'Saving…' : 'Save'}
            </button>
          </>
        }
      >
        <form id="move-conv-form" onSubmit={handleMoveSubmit}>
          <label htmlFor="move-conv-project" className="winx-label">
            Project for &ldquo;{moveTarget?.title}&rdquo;
          </label>
          <select
            id="move-conv-project"
            className="winx-select"
            value={moveProjectId}
            disabled={Boolean(busyActionId)}
            onChange={(e) => setMoveProjectId(e.target.value)}
          >
            <option value="">None (General conversation history)</option>
            {activeProjects.map((proj) => (
              <option key={proj.id} value={proj.id}>
                {proj.name}
              </option>
            ))}
          </select>
        </form>
      </Modal>
    </>
  );
}
