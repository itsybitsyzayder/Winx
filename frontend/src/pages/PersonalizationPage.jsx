import { useEffect, useState } from 'react';
import { useApp } from '../contexts/AppContext.jsx';

const MAX_GLOBAL_INSTRUCTIONS = 8000;

const LANGUAGE_PRESETS = [
  { value: '', label: 'Default (match my prompt)' },
  { value: 'English', label: 'English' },
  { value: 'Spanish', label: 'Spanish' },
  { value: 'French', label: 'French' },
  { value: 'German', label: 'German' },
  { value: 'Japanese', label: 'Japanese' },
  { value: 'Tagalog', label: 'Tagalog' },
  { value: '__custom__', label: 'Custom language…' },
];

const RESPONSE_LENGTH_OPTIONS = [
  { value: '', label: 'Default (adaptive)' },
  { value: 'concise', label: 'Concise — Short, direct answers without padding' },
  { value: 'balanced', label: 'Balanced — Clear detail with reasonable brevity' },
  { value: 'detailed', label: 'Detailed — Thorough explanations covering nuances' },
];

const COMMUNICATION_STYLE_OPTIONS = [
  { value: '', label: 'Default' },
  { value: 'casual', label: 'Casual' },
  { value: 'professional', label: 'Professional' },
  { value: 'conversational', label: 'Conversational' },
  { value: 'academic', label: 'Academic' },
  { value: 'friendly', label: 'Friendly' },
];

const RESPONSE_TONE_OPTIONS = [
  { value: '', label: 'Default' },
  { value: 'neutral', label: 'Neutral' },
  { value: 'friendly', label: 'Friendly' },
  { value: 'formal', label: 'Formal' },
  { value: 'encouraging', label: 'Encouraging' },
  { value: 'direct', label: 'Direct' },
];

const FORMATTING_OPTIONS = [
  { value: '', label: 'Default' },
  { value: 'paragraphs', label: 'Paragraph-based prose' },
  { value: 'structured', label: 'Structured headings and lists' },
  { value: 'minimal', label: 'Minimal formatting' },
  { value: 'detailed_structured', label: 'Detailed structured sections' },
];

const EXPLANATION_DETAIL_OPTIONS = [
  { value: '', label: 'Default' },
  { value: 'simple', label: 'Simple — Step-by-step and accessible' },
  { value: 'moderate', label: 'Moderate — Balanced depth for informed readers' },
  { value: 'advanced', label: 'Advanced — In-depth without oversimplifying' },
];

const TECHNICAL_LANGUAGE_OPTIONS = [
  { value: '', label: 'Default' },
  { value: 'avoid', label: 'Avoid unnecessary technical terminology' },
  { value: 'appropriate', label: 'Use technical terms when appropriate' },
  { value: 'prefer_technical', label: 'Prefer precise technical explanations' },
];

const KNOWN_LANGUAGES = new Set(['', 'English', 'Spanish', 'French', 'German', 'Japanese', 'Tagalog']);

export default function PersonalizationPage() {
  const {
    personalization,
    globalInstructions,
    personalizationLoading,
    personalizationError,
    refreshPersonalization,
    updatePersonalization,
    saveGlobalInstructions,
    toggleGlobalInstructions,
    clearGlobalInstructions,
  } = useApp();

  // Global custom instructions draft
  const [instructionsText, setInstructionsText] = useState(globalInstructions.instructions || '');
  const [instructionsEnabled, setInstructionsEnabled] = useState(
    globalInstructions.isEnabled !== false,
  );
  const [savingInstructions, setSavingInstructions] = useState(false);

  // Personalization settings draft
  const [form, setForm] = useState(personalization);
  const [useCustomLanguage, setUseCustomLanguage] = useState(false);
  const [customLanguage, setCustomLanguage] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    setInstructionsText(globalInstructions.instructions || '');
    setInstructionsEnabled(globalInstructions.isEnabled !== false);
  }, [globalInstructions.instructions, globalInstructions.isEnabled]);

  useEffect(() => {
    setForm(personalization);
    const lang = personalization.preferredLanguage || '';
    if (lang && !KNOWN_LANGUAGES.has(lang)) {
      setUseCustomLanguage(true);
      setCustomLanguage(lang);
    } else {
      setUseCustomLanguage(false);
      setCustomLanguage('');
    }
  }, [personalization]);

  const handleSaveInstructions = async (e) => {
    e.preventDefault();
    if (savingInstructions) return;
    setSavingInstructions(true);
    try {
      await saveGlobalInstructions({
        instructions: instructionsText,
        isEnabled: instructionsEnabled,
      });
    } finally {
      setSavingInstructions(false);
    }
  };

  const handleToggleInstructions = async () => {
    const next = !instructionsEnabled;
    setInstructionsEnabled(next);
    await toggleGlobalInstructions(next);
  };

  const handleClearInstructions = async () => {
    if (savingInstructions) return;
    setSavingInstructions(true);
    try {
      const res = await clearGlobalInstructions();
      if (res) {
        setInstructionsText('');
        setInstructionsEnabled(false);
      }
    } finally {
      setSavingInstructions(false);
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    if (savingSettings) return;
    setSavingSettings(true);
    try {
      await updatePersonalization({
        ...form,
        preferredLanguage: useCustomLanguage ? customLanguage.trim() : form.preferredLanguage,
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleResetSettings = async () => {
    if (savingSettings) return;
    setSavingSettings(true);
    try {
      const empty = {
        preferredLanguage: '',
        responseLength: '',
        communicationStyle: '',
        responseTone: '',
        formattingPreference: '',
        explanationDetail: '',
        technicalLanguagePreference: '',
      };
      const res = await updatePersonalization(empty);
      if (res) {
        setForm(res);
        setUseCustomLanguage(false);
        setCustomLanguage('');
      }
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="winx-page-container winx-page-container-narrow">
      <div className="winx-page-header">
        <div>
          <h2 className="winx-page-title">Personalization</h2>
          <p className="winx-page-subtitle">
            Configure how Winx communicates, formats answers, and follows global instructions.
            Active project instructions take precedence when working inside a project.
          </p>
        </div>
      </div>

      {personalizationError && (
        <div className="winx-notice mb-4" role="alert">
          <p className="mb-2">{personalizationError}</p>
          <button
            type="button"
            className="winx-btn winx-btn-secondary winx-btn-sm"
            onClick={refreshPersonalization}
          >
            Retry
          </button>
        </div>
      )}

      {personalizationLoading ? (
        <div className="winx-typing-line py-4">Loading personalization settings…</div>
      ) : (
        <>
          {/* Global Custom Instructions */}
          <form onSubmit={handleSaveInstructions} className="winx-settings-section">
            <div className="d-flex align-items-center justify-content-between gap-3 mb-2">
              <div>
                <h3 className="winx-section-title mb-1">Global Custom Instructions</h3>
                <p className="winx-section-desc mb-0">
                  Explicit behavioral guidance applied across conversations whenever enabled.
                </p>
              </div>
              <div className="d-flex align-items-center gap-2 flex-shrink-0">
                <span className="winx-list-meta">
                  {instructionsEnabled ? 'Active' : 'Disabled'}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={instructionsEnabled}
                  className="winx-switch"
                  onClick={handleToggleInstructions}
                  aria-label="Enable global custom instructions"
                >
                  <span className="winx-switch-thumb" />
                </button>
              </div>
            </div>

            <textarea
              className="winx-textarea mt-2"
              rows={6}
              maxLength={MAX_GLOBAL_INSTRUCTIONS}
              value={instructionsText}
              disabled={savingInstructions}
              onChange={(e) => setInstructionsText(e.target.value)}
              placeholder="e.g., Use clear and natural language. Explain complicated concepts in manageable steps. Do not rewrite creative writing unless explicitly requested."
              aria-label="Global custom instructions"
            />

            <div className="d-flex align-items-center justify-content-between mt-2 flex-wrap gap-2">
              <span className="winx-list-meta winx-tabular-nums">
                {instructionsText.length.toLocaleString()} / {MAX_GLOBAL_INSTRUCTIONS.toLocaleString()}{' '}
                characters
              </span>
              <div className="d-flex align-items-center gap-2">
                <button
                  type="button"
                  className="winx-btn winx-btn-ghost winx-btn-sm"
                  disabled={savingInstructions || !instructionsText}
                  onClick={handleClearInstructions}
                >
                  Clear
                </button>
                <button
                  type="submit"
                  className="winx-btn winx-btn-primary winx-btn-sm"
                  disabled={savingInstructions}
                >
                  {savingInstructions ? 'Saving…' : 'Save Instructions'}
                </button>
              </div>
            </div>
          </form>

          {/* Global Personalization Settings */}
          <form onSubmit={handleSaveSettings}>
            <section className="winx-settings-section">
              <h3 className="winx-section-title">Language & Length</h3>
              <p className="winx-section-desc">
                Default language and depth. Explicit requests in any chat message always take
                precedence.
              </p>

              <div className="winx-setting-row">
                <div>
                  <label htmlFor="pref-language" className="winx-setting-label">
                    Preferred language
                  </label>
                  <div className="winx-setting-hint">
                    Guides default replies without forcing translation when you write in another
                    language.
                  </div>
                </div>
                <div className="d-flex flex-column gap-2 align-items-end">
                  <select
                    id="pref-language"
                    className="winx-select winx-select-inline"
                    value={useCustomLanguage ? '__custom__' : form.preferredLanguage}
                    disabled={savingSettings}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '__custom__') {
                        setUseCustomLanguage(true);
                      } else {
                        setUseCustomLanguage(false);
                        setCustomLanguage('');
                        setForm((prev) => ({ ...prev, preferredLanguage: val }));
                      }
                    }}
                  >
                    {LANGUAGE_PRESETS.map((opt) => (
                      <option key={opt.value || 'default'} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  {useCustomLanguage && (
                    <input
                      type="text"
                      className="winx-input"
                      style={{ maxWidth: '220px' }}
                      maxLength={60}
                      placeholder="Enter language name…"
                      value={customLanguage}
                      disabled={savingSettings}
                      onChange={(e) => setCustomLanguage(e.target.value)}
                      aria-label="Custom preferred language"
                    />
                  )}
                </div>
              </div>

              <div className="winx-setting-row">
                <div>
                  <label htmlFor="pref-length" className="winx-setting-label">
                    Response length
                  </label>
                  <div className="winx-setting-hint">
                    Choose concise, balanced, or detailed default responses.
                  </div>
                </div>
                <select
                  id="pref-length"
                  className="winx-select winx-select-inline"
                  value={form.responseLength}
                  disabled={savingSettings}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, responseLength: e.target.value }))
                  }
                >
                  {RESPONSE_LENGTH_OPTIONS.map((opt) => (
                    <option key={opt.value || 'default'} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </section>

            <section className="winx-settings-section">
              <h3 className="winx-section-title">Style, Tone & Formatting</h3>
              <p className="winx-section-desc">
                Shape how Winx voices and organizes standard responses.
              </p>

              <div className="winx-setting-row">
                <div>
                  <label htmlFor="pref-style" className="winx-setting-label">
                    Communication style
                  </label>
                  <div className="winx-setting-hint">Overall register for conversations.</div>
                </div>
                <select
                  id="pref-style"
                  className="winx-select winx-select-inline"
                  value={form.communicationStyle}
                  disabled={savingSettings}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, communicationStyle: e.target.value }))
                  }
                >
                  {COMMUNICATION_STYLE_OPTIONS.map((opt) => (
                    <option key={opt.value || 'default'} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="winx-setting-row">
                <div>
                  <label htmlFor="pref-tone" className="winx-setting-label">
                    Response tone
                  </label>
                  <div className="winx-setting-hint">Emotional register and directness.</div>
                </div>
                <select
                  id="pref-tone"
                  className="winx-select winx-select-inline"
                  value={form.responseTone}
                  disabled={savingSettings}
                  onChange={(e) => setForm((prev) => ({ ...prev, responseTone: e.target.value }))}
                >
                  {RESPONSE_TONE_OPTIONS.map((opt) => (
                    <option key={opt.value || 'default'} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="winx-setting-row">
                <div>
                  <label htmlFor="pref-formatting" className="winx-setting-label">
                    Formatting preference
                  </label>
                  <div className="winx-setting-hint">
                    Prefer flowing paragraphs, headings and lists, or minimal markup.
                  </div>
                </div>
                <select
                  id="pref-formatting"
                  className="winx-select winx-select-inline"
                  value={form.formattingPreference}
                  disabled={savingSettings}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, formattingPreference: e.target.value }))
                  }
                >
                  {FORMATTING_OPTIONS.map((opt) => (
                    <option key={opt.value || 'default'} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </section>

            <section className="winx-settings-section">
              <h3 className="winx-section-title">Explanations & Terminology</h3>
              <p className="winx-section-desc">
                Control how technical concepts are broken down and worded.
              </p>

              <div className="winx-setting-row">
                <div>
                  <label htmlFor="pref-detail" className="winx-setting-label">
                    Explanation detail
                  </label>
                  <div className="winx-setting-hint">
                    How deeply complex topics should be unpacked.
                  </div>
                </div>
                <select
                  id="pref-detail"
                  className="winx-select winx-select-inline"
                  value={form.explanationDetail}
                  disabled={savingSettings}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, explanationDetail: e.target.value }))
                  }
                >
                  {EXPLANATION_DETAIL_OPTIONS.map((opt) => (
                    <option key={opt.value || 'default'} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="winx-setting-row">
                <div>
                  <label htmlFor="pref-tech-lang" className="winx-setting-label">
                    Technical language
                  </label>
                  <div className="winx-setting-hint">
                    Never compromises accuracy or explicit user instructions.
                  </div>
                </div>
                <select
                  id="pref-tech-lang"
                  className="winx-select winx-select-inline"
                  value={form.technicalLanguagePreference}
                  disabled={savingSettings}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      technicalLanguagePreference: e.target.value,
                    }))
                  }
                >
                  {TECHNICAL_LANGUAGE_OPTIONS.map((opt) => (
                    <option key={opt.value || 'default'} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </section>

            <div className="d-flex align-items-center justify-content-end gap-2">
              <button
                type="button"
                className="winx-btn winx-btn-secondary"
                disabled={savingSettings}
                onClick={handleResetSettings}
              >
                Reset to Defaults
              </button>
              <button
                type="submit"
                className="winx-btn winx-btn-primary"
                disabled={savingSettings}
              >
                {savingSettings ? 'Saving…' : 'Save Preferences'}
              </button>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
