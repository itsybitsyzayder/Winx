import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext.jsx';
import { useApp } from '../contexts/AppContext.jsx';
import { getHealth } from '../services/api.js';

export default function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const { models, settings, updateSettings, showToast } = useApp();
  const [backendStatus, setBackendStatus] = useState('checking'); // checking | online | offline
  const [supabaseConfigured, setSupabaseConfigured] = useState(false);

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
            <div className="winx-setting-hint">Private single-user instance (Phase 1 UI).</div>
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
              Default model (local preview)
            </label>
            <div className="winx-setting-hint">
              Provider API keys remain strictly on the backend once live models are connected.
            </div>
          </div>
          <select
            id="settings-default-model"
            className="winx-select winx-select-inline"
            value={settings.selectedModel}
            onChange={(e) => {
              updateSettings({ selectedModel: e.target.value });
              showToast('Default mock model updated.');
            }}
          >
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.provider})
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Data & Privacy */}
      <section className="winx-settings-section">
        <h3 className="winx-section-title">Data & Privacy</h3>
        <div className="winx-setting-row">
          <div>
            <div className="winx-setting-label">Export workspace data</div>
            <div className="winx-setting-hint">
              Available once Supabase persistence and private authentication are implemented.
            </div>
          </div>
          <button
            type="button"
            className="winx-btn winx-btn-secondary"
            onClick={() =>
              showToast('Workspace export will be enabled once Supabase persistence is added.')
            }
          >
            Export (Coming Soon)
          </button>
        </div>
      </section>
    </div>
  );
}
