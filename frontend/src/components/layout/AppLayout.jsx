import { useState } from 'react';
import { Outlet } from 'react-router';
import Sidebar from './Sidebar.jsx';
import Header from './Header.jsx';
import ToastContainer from '../common/ToastContainer.jsx';

export default function AppLayout() {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  return (
    <div className="winx-shell">
      {mobileDrawerOpen && (
        <div
          className="winx-sidebar-backdrop"
          onClick={() => setMobileDrawerOpen(false)}
          aria-hidden="true"
        />
      )}

      <Sidebar
        collapsed={sidebarCollapsed}
        mobileOpen={mobileDrawerOpen}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        onCloseMobile={() => setMobileDrawerOpen(false)}
      />

      <div className="winx-main-column">
        <Header onOpenMobileMenu={() => setMobileDrawerOpen(true)} />
        <main className="winx-content">
          <Outlet />
        </main>
      </div>

      <ToastContainer />
    </div>
  );
}
