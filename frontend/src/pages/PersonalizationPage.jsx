import { useState } from 'react';
import { useApp } from '../contexts/AppContext.jsx';
import { INITIAL_PERSONALIZATION } from '../utils/mockData.js';

const RESPONSE_STYLES = [
  'Balanced & Structured',
  'Direct & Concise',
  'Editorial & Analytical',
  'Creative & Exploratory',
];

const RESPONSE_LENGTHS = ['Short', 'Medium', 'Detailed'];

const WRITING_TONES = [
  'Atmospheric & Grounded',
  'Crisp & Minimalist',
  'Lyrical & Expressive',
  'Technical & Precise',
];

export default function PersonalizationPage() {
  const { personalization, updatePersonalization } = useApp();
  const [form, setForm] = useState(personalization);

  const handleSave = (e) => {
    e.preventDefault();
    updatePersonalization(form);
  };

  const handleReset = () => {
    setForm(INITIAL_PERSONALIZATION);
    updatePersonalization(INITIAL_PERSONALIZATION);
  };

  const toggleField = (field) => {
    setForm((prev) => ({ ...prev, [field]: !prev[field] }));
  };

  return (
    <div className="winx-page-container winx-page-container-narrow">
      <div className="winx-page-header">
        <div>
          <h2 className="winx-page-title">Personalization</h2>
          <p className="winx-page-subtitle">
            Default instructions and writing preferences applied across conversations. Saved in
            local React state during Phase 1.
          </p>
        </div>
      </div>

      <form onSubmit={handleSave}>
        <section className="winx-settings-section">
          <h3 className="winx-section-title">Global Custom Instructions</h3>
          <p className="winx-section-desc">
            Used in regular chats unless overridden by a specific project’s instructions.
          </p>
          <textarea
            className="winx-textarea"
            rows={5}
            value={form.customInstructions}
            onChange={(e) => setForm((prev) => ({ ...prev, customInstructions: e.target.value }))}
            aria-label="Global custom instructions"
          />
        </section>

        <section className="winx-settings-section">
          <h3 className="winx-section-title">Response & Writing Style</h3>
          <p className="winx-section-desc">
            Shape default structure, length, and editorial tone.
          </p>

          <div className="winx-setting-row">
            <div>
              <label htmlFor="pref-style" className="winx-setting-label">
                Response style
              </label>
              <div className="winx-setting-hint">How answers are organized by default.</div>
            </div>
            <select
              id="pref-style"
              className="winx-select winx-select-inline"
              value={form.responseStyle}
              onChange={(e) => setForm((prev) => ({ ...prev, responseStyle: e.target.value }))}
            >
              {RESPONSE_STYLES.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div className="winx-setting-row">
            <div>
              <label htmlFor="pref-length" className="winx-setting-label">
                Response length
              </label>
              <div className="winx-setting-hint">Target depth for standard replies.</div>
            </div>
            <select
              id="pref-length"
              className="winx-select winx-select-inline"
              value={form.responseLength}
              onChange={(e) => setForm((prev) => ({ ...prev, responseLength: e.target.value }))}
            >
              {RESPONSE_LENGTHS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div className="winx-setting-row">
            <div>
              <label htmlFor="pref-tone" className="winx-setting-label">
                Writing tone
              </label>
              <div className="winx-setting-hint">Preferred register for drafting and revisions.</div>
            </div>
            <select
              id="pref-tone"
              className="winx-select winx-select-inline"
              value={form.writingTone}
              onChange={(e) => setForm((prev) => ({ ...prev, writingTone: e.target.value }))}
            >
              {WRITING_TONES.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
        </section>

        <section className="winx-settings-section">
          <h3 className="winx-section-title">Editorial Options</h3>
          <p className="winx-section-desc">Fine-tune how Winx handles feedback and sources.</p>

          <div className="winx-setting-row">
            <div>
              <div className="winx-setting-label">Avoid common prose clichés</div>
              <div className="winx-setting-hint">
                Favor grounded, specific imagery during fiction feedback.
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={form.avoidCliches}
              className="winx-switch"
              onClick={() => toggleField('avoidCliches')}
              aria-label="Toggle avoid clichés"
            >
              <span className="winx-switch-thumb" />
            </button>
          </div>

          <div className="winx-setting-row">
            <div>
              <div className="winx-setting-label">Cite retrieved chapters & sources</div>
              <div className="winx-setting-hint">
                Show which stored passages informed a response once retrieval is connected.
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={form.citeSources}
              className="winx-switch"
              onClick={() => toggleField('citeSources')}
              aria-label="Toggle cite sources"
            >
              <span className="winx-switch-thumb" />
            </button>
          </div>

          <div className="winx-setting-row">
            <div>
              <div className="winx-setting-label">Propose new memories automatically</div>
              <div className="winx-setting-hint">
                Queue candidate facts for review after conversations (Phase 8 placeholder).
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={form.autoMemoryProposals}
              className="winx-switch"
              onClick={() => toggleField('autoMemoryProposals')}
              aria-label="Toggle automatic memory proposals"
            >
              <span className="winx-switch-thumb" />
            </button>
          </div>
        </section>

        <div className="d-flex align-items-center justify-content-end gap-2">
          <button type="button" className="winx-btn winx-btn-secondary" onClick={handleReset}>
            Reset Defaults
          </button>
          <button type="submit" className="winx-btn winx-btn-primary">
            Save Preferences
          </button>
        </div>
      </form>
    </div>
  );
}
