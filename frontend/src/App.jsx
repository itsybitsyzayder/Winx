import { Suspense, lazy } from 'react';
import { Routes, Route } from 'react-router';
import ProtectedRoute from './components/auth/ProtectedRoute.jsx';
import AppLayout from './components/layout/AppLayout.jsx';

// Route-level code splitting for faster initial load and smaller production chunks.
const HomePage = lazy(() => import('./pages/HomePage.jsx'));
const ChatPage = lazy(() => import('./pages/ChatPage.jsx'));
const ProjectsPage = lazy(() => import('./pages/ProjectsPage.jsx'));
const ProjectWorkspacePage = lazy(() => import('./pages/ProjectWorkspacePage.jsx'));
const LibraryPage = lazy(() => import('./pages/LibraryPage.jsx'));
const MemoryPage = lazy(() => import('./pages/MemoryPage.jsx'));
const PersonalizationPage = lazy(() => import('./pages/PersonalizationPage.jsx'));
const SettingsPage = lazy(() => import('./pages/SettingsPage.jsx'));
const LoginPage = lazy(() => import('./pages/LoginPage.jsx'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage.jsx'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage.jsx'));

function RouteLoadingFallback() {
  return (
    <div className="winx-page-container winx-page-container-narrow">
      <div className="winx-typing-line py-4">Loading…</div>
    </div>
  );
}

// Application routes.
// /login and /reset-password are public; all workspace routes require authentication.
export default function App() {
  return (
    <Suspense fallback={<RouteLoadingFallback />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route element={<ProtectedRoute />}>
          <Route element={<AppLayout />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/chat/:conversationId" element={<ChatPage />} />
            <Route path="/projects" element={<ProjectsPage />} />
            <Route path="/projects/:projectId" element={<ProjectWorkspacePage />} />
            <Route path="/library" element={<LibraryPage />} />
            <Route path="/memory" element={<MemoryPage />} />
            <Route path="/personalization" element={<PersonalizationPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Route>
      </Routes>
    </Suspense>
  );
}
