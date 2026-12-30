import { Routes, Route } from 'react-router';
import AppLayout from './components/layout/AppLayout.jsx';
import HomePage from './pages/HomePage.jsx';
import ChatPage from './pages/ChatPage.jsx';
import ProjectsPage from './pages/ProjectsPage.jsx';
import ProjectWorkspacePage from './pages/ProjectWorkspacePage.jsx';
import LibraryPage from './pages/LibraryPage.jsx';
import MemoryPage from './pages/MemoryPage.jsx';
import PersonalizationPage from './pages/PersonalizationPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';

// Application routes. Main screens share AppLayout; /login is standalone.
export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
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
    </Routes>
  );
}
