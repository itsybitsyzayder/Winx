import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext.jsx';
import { useApp } from '../contexts/AppContext.jsx';
import { exportWorkspaceBackupApi, getAuthMe, getHealth } from '../services/api.js';

export default function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const { models, settings, updateSettings, showToast } = useApp();
  const [backendStatus, setBackendStatus] = useState('checking'); // checking | online | offline
  const [supabaseConfigured, setSupabaseConfigured] = useState(false);
  const [ownerAuthStatus, setOwnerAuthStatus] = useState({ state: 'checking', detail: 'Checking…' });
  const [exportingBackup, setExportingBackup] = useState(false);

  useEffect(() => {
    let ignore = false;
    getHealth()
      .then((data) => {
        if (!ignore) {
          setBackendStatus('online');
          setSupabaseConfigured(Boolean(data.supabaseConfigured));
        }
      })
      .catch(() => {
        if (!ignore) setBackendStatus('offline');
      });

    getAuthMe()
      .then((data) => {
        if (!ignore) {
          setOwnerAuthStatus({
            state: 'verified',
            detail: `Verified (${data.user?.email || 'owner'})`,
          });
        }
      })
      .catch((err) => {
        if (!ignore) {
          setOwnerAuthStatus({
            state: 'denied',
            detail: err?.message || 'Not verified',
          });
        }
      });
    return () => {
      ignore = true;
    };
  }, []);

  return (
    <div className="winx-page-container winx-page-container-narrow">
      <div className="winx-page-header">
        <div>
          <h2 className="winx-page-title">Settings</h2>
          <p className="winx-page-subtitle">
            Appearance, workspace preferences, and local system status.
          </p>
        </div>
      </div>

      {/* General */}
      <section className="winx-settings-section">
        <h3 className="winx-section-title">General</h3>
        <div className="winx-setting-row">
          <div>
            <div className="winx-setting-label">Workspace edition</div>
            <div className="winx-setting-hint">Private single-user AI workspace.</div>
          </div>
          <span className="winx-text-secondary">Private Edition</span>
        </div>

        <div className="winx-setting-row">
          <div>
            <div className="winx-setting-label">Backend API</div>
            <div className="winx-setting-hint">Health check via /api/health.</div>
          </div>
          <span className="winx-text-secondary">
            <span
              className={`winx-status-dot ${
                backendStatus === 'online'
                  ? 'winx-status-dot-success'
                  : backendStatus === 'offline'
                    ? 'winx-status-dot-warning'
                    : ''
              }`}
            />
            {backendStatus === 'online'
              ? 'Online'
              : backendStatus === 'offline'
                ? 'Offline'
                : 'Checking…'}
          </span>
        </div>

        <div className="winx-setting-row">
          <div>
            <div className="winx-setting-label">Supabase credentials</div>
            <div className="winx-setting-hint">Configured on the Express backend.</div>
          </div>
          <span className="winx-text-secondary">
            <span
              className={`winx-status-dot ${
                supabaseConfigured ? 'winx-status-dot-success' : ''
              }`}
            />
            {supabaseConfigured ? 'Configured' : 'Not configured'}
          </span>
        </div>

        <div className="winx-setting-row">
          <div>
            <div className="winx-setting-label">Backend owner verification</div>
            <div className="winx-setting-hint">JWT and OWNER_USER_ID check via /api/auth/me.</div>
          </div>
          <span className="winx-text-secondary">
            <span
              className={`winx-status-dot ${
                ownerAuthStatus.state === 'verified'
                  ? 'winx-status-dot-success'
                  : ownerAuthStatus.state === 'denied'
                    ? 'winx-status-dot-warning'
                    : ''
              }`}
            />
            {ownerAuthStatus.detail}
          </span>
        </div>
      </section>

      {/* Appearance */}
      <section className="winx-settings-section">
        <h3 className="winx-section-title">Appearance</h3>
        <div className="winx-setting-row">
          <div>
            <div className="winx-setting-label">Color theme</div>
            <div className="winx-setting-hint">
              Dark mode is the default; switch to light mode for bright environments.
            </div>
          </div>

          <div className="winx-segmented" role="group" aria-label="Color theme">
            <button
              type="button"
              className={`winx-segmented-btn ${theme === 'dark' ? 'is-active' : ''}`}
              onClick={() => {
                setTheme('dark');
                showToast('Dark theme enabled.');
              }}
            >
              <Moon size={14} />
              Dark
            </button>
            <button
              type="button"
              className={`winx-segmented-btn ${theme === 'light' ? 'is-active' : ''}`}
              onClick={() => {
                setTheme('light');
                showToast('Light theme enabled.');
              }}
            >
              <Sun size={14} />
              Light
            </button>
          </div>
        </div>
      </section>

      {/* Application Preferences */}
      <section className="winx-settings-section">
        <h3 className="winx-section-title">Application</h3>
        <div className="winx-setting-row">
          <div>
            <div className="winx-setting-label">Show message timestamps</div>
            <div className="winx-setting-hint">Display time beneath user and assistant turns.</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.showTimestamps}
            className="winx-switch"
            onClick={() => updateSettings({ showTimestamps: !settings.showTimestamps })}
            aria-label="Toggle message timestamps"
          >
            <span className="winx-switch-thumb" />
          </button>
        </div>

        <div className="winx-setting-row">
          <div>
            <div className="winx-setting-label">Send message on Enter</div>
            <div className="winx-setting-hint">
              Press Enter to send and Shift + Enter to insert a new line.
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.sendOnEnter}
            className="winx-switch"
            onClick={() => updateSettings({ sendOnEnter: !settings.sendOnEnter })}
            aria-label="Toggle send on Enter"
          >
            <span className="winx-switch-thumb" />
          </button>
        </div>
      </section>

      {/* Model Preferences */}
      <section className="winx-settings-section">
        <h3 className="winx-section-title">Models</h3>
        <div className="winx-setting-row">
          <div>
            <label htmlFor="settings-default-model" className="winx-setting-label">
              Default model
            </label>
            <div className="winx-setting-hint">
              Only models with configured backend API keys appear here. Keys never leave the server.
            </div>
          </div>
          <select
            id="settings-default-model"
            className="winx-select winx-select-inline"
            value={settings.selectedModel}
            disabled={models.length === 0}
            onChange={(e) => {
              updateSettings({ selectedModel: e.target.value });
              showToast('Default model updated.');
            }}
          >
            {models.length === 0 ? (
              <option value="">No models configured</option>
            ) : (
              models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.displayName} ({m.providerName})
                </option>
              ))
            )}
          </select>
        </div>
      </section>

      {/* Data & Privacy */}
      <section className="winx-settings-section">
        <h3 className="winx-section-title">Data & Privacy</h3>
        <div className="winx-setting-row">
          <div>
            <div className="winx-setting-label">Export workspace backup</div>
            <div className="winx-setting-hint">
              Download a JSON backup of your projects, conversations, messages, documents, chapters,
              memories, personalization, and story intelligence (no credentials included).
            </div>
          </div>
          <button
            type="button"
            className="winx-btn winx-btn-secondary"
            disabled={exportingBackup}
            onClick={async () => {
              if (exportingBackup) return;
              setExportingBackup(true);
              try {
                const filename = await exportWorkspaceBackupApi();
                showToast(`Downloaded ${filename}`, 'success');
              } catch (err) {
                showToast(err?.message || 'Unable to export workspace backup.', 'warning');
              } finally {
                setExportingBackup(false);
              }
            }}
          >
            {exportingBackup ? 'Exporting…' : 'Export JSON Backup'}
          </button>
        </div>
      </section>
    </div>
  );
}
