import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Plus, RefreshCw, Search, Sparkles, Trash2, X } from 'lucide-react';
import {
  approveStoryCandidateApi,
  createStoryCharacterApi,
  createStoryEventApi,
  createStoryFactApi,
  createStoryLocationApi,
  createStoryRelationshipApi,
  deleteStoryCharacterApi,
  deleteStoryEventApi,
  deleteStoryFactApi,
  deleteStoryLocationApi,
  deleteStoryRelationshipApi,
  listContinuityIssuesApi,
  listStoryCandidatesApi,
  listStoryCharactersApi,
  listStoryEventsApi,
  listStoryFactsApi,
  listStoryLocationsApi,
  listStoryRelationshipsApi,
  rejectStoryCandidateApi,
  runContinuityCheckApi,
  runStoryAnalysisApi,
  updateContinuityIssueApi,
  updateStoryEventApi,
} from '../../services/api.js';
import EmptyState from '../common/EmptyState.jsx';
import Modal from '../common/Modal.jsx';

const SUB_TABS = [
  { id: 'characters', label: 'Characters' },
  { id: 'relationships', label: 'Relationships' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'locations', label: 'Locations' },
  { id: 'facts', label: 'Story Facts' },
  { id: 'continuity', label: 'Continuity' },
  { id: 'candidates', label: 'Review' },
];

export default function StoryWorkspacePanel({ projectId, showToast }) {
  const [subTab, setSubTab] = useState('characters');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  const [characters, setCharacters] = useState([]);
  const [relationships, setRelationships] = useState([]);
  const [events, setEvents] = useState([]);
  const [locations, setLocations] = useState([]);
  const [facts, setFacts] = useState([]);
  const [issues, setIssues] = useState([]);
  const [candidates, setCandidates] = useState([]);

  const [runningAnalysis, setRunningAnalysis] = useState(false);
  const [runningContinuity, setRunningContinuity] = useState(false);

  // Simple create modal state
  const [createModal, setCreateModal] = useState(null); // 'character' | 'relationship' | 'event' | 'location' | 'fact'
  const [draft, setDraft] = useState({});
  const [saving, setSaving] = useState(false);

  const loadAll = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setError('');
    try {
      const [cRes, rRes, eRes, lRes, fRes, iRes, candRes] = await Promise.all([
        listStoryCharactersApi(projectId),
        listStoryRelationshipsApi(projectId),
        listStoryEventsApi(projectId),
        listStoryLocationsApi(projectId),
        listStoryFactsApi(projectId),
        listContinuityIssuesApi(projectId),
        listStoryCandidatesApi(projectId),
      ]);
      setCharacters(cRes.characters ?? []);
      setRelationships(rRes.relationships ?? []);
      setEvents(eRes.events ?? []);
      setLocations(lRes.locations ?? []);
      setFacts(fRes.facts ?? []);
      setIssues(iRes.issues ?? []);
      setCandidates(candRes.candidates ?? []);
    } catch (err) {
      setError(err?.message || 'Unable to load story intelligence data.');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const charNameById = useMemo(
    () => Object.fromEntries(characters.map((c) => [c.id, c.name])),
    [characters],
  );
  const locNameById = useMemo(
    () => Object.fromEntries(locations.map((l) => [l.id, l.name])),
    [locations],
  );

  const pendingCandidates = useMemo(
    () => candidates.filter((c) => c.review_status === 'pending'),
    [candidates],
  );
  const openIssuesCount = useMemo(
    () => issues.filter((i) => i.review_status === 'open').length,
    [issues],
  );

  const handleAnalyze = async () => {
    if (runningAnalysis) return;
    setRunningAnalysis(true);
    try {
      const res = await runStoryAnalysisApi(projectId);
      if (res.skipped) {
        showToast(res.reason || 'Nothing new to analyze.');
      } else {
        showToast(
          `Extracted ${res.createdCount ?? 0} pending candidates for review.`,
          'success',
        );
        setSubTab('candidates');
        await loadAll();
      }
    } catch (err) {
      showToast(err?.message || 'Unable to analyze story sources.', 'warning');
    } finally {
      setRunningAnalysis(false);
    }
  };

  const handleContinuityCheck = async () => {
    if (runningContinuity) return;
    setRunningContinuity(true);
    try {
      const res = await runContinuityCheckApi(projectId);
      showToast(
        res.newIssues?.length
          ? `Found ${res.newIssues.length} new continuity observation(s).`
          : 'No new continuity issues detected.',
        res.newIssues?.length ? 'warning' : 'success',
      );
      await loadAll();
    } catch (err) {
      showToast(err?.message || 'Unable to run continuity check.', 'warning');
    } finally {
      setRunningContinuity(false);
    }
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    if (saving || !createModal) return;
    setSaving(true);
    try {
      if (createModal === 'character') {
        const res = await createStoryCharacterApi(projectId, {
          name: draft.name,
          aliases: draft.aliases,
          role: draft.role,
          status: draft.status || 'active',
          description: draft.description,
        });
        if (res.duplicateWarning) {
          showToast(res.duplicateWarning.reason, 'warning');
        } else {
          showToast('Character added.', 'success');
        }
      } else if (createModal === 'relationship') {
        await createStoryRelationshipApi(projectId, {
          characterAId: draft.characterAId,
          characterBId: draft.characterBId,
          relationshipType: draft.relationshipType,
          status: draft.status || 'current',
          description: draft.description,
        });
        showToast('Relationship added.', 'success');
      } else if (createModal === 'event') {
        await createStoryEventApi(projectId, {
          title: draft.title,
          eventType: draft.eventType || 'plot_development',
          storyDate: draft.storyDate || '',
          datePrecision: draft.datePrecision || 'unknown',
          chronologicalOrder: Number(draft.chronologicalOrder ?? events.length + 1),
          status: draft.status || 'confirmed',
          locationId: draft.locationId || null,
          description: draft.description,
        });
        showToast('Timeline event added.', 'success');
      } else if (createModal === 'location') {
        const res = await createStoryLocationApi(projectId, {
          name: draft.name,
          locationType: draft.locationType || 'city',
          parentLocationId: draft.parentLocationId || null,
          description: draft.description,
        });
        if (res.duplicateWarning) {
          showToast(res.duplicateWarning.reason, 'warning');
        } else {
          showToast('Location added.', 'success');
        }
      } else if (createModal === 'fact') {
        await createStoryFactApi(projectId, {
          fact: draft.fact,
          category: draft.category || 'world_rule',
          sourceReference: draft.sourceReference || '',
        });
        showToast('Story fact added.', 'success');
      }
      setCreateModal(null);
      setDraft({});
      await loadAll();
    } catch (err) {
      showToast(err?.message || 'Unable to save entry.', 'warning');
    } finally {
      setSaving(false);
    }
  };

  const handleShiftEventOrder = async (idx, delta) => {
    const swapIdx = idx + delta;
    if (swapIdx < 0 || swapIdx >= events.length) return;
    const evA = events[idx];
    const evB = events[swapIdx];
    try {
      await Promise.all([
        updateStoryEventApi(evA.id, { chronologicalOrder: swapIdx + 1 }),
        updateStoryEventApi(evB.id, { chronologicalOrder: idx + 1 }),
      ]);
      await loadAll();
    } catch (err) {
      showToast(err?.message || 'Unable to reorder timeline events.', 'warning');
    }
  };

  const filteredChars = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return characters;
    return characters.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.aliases || []).some((a) => a.toLowerCase().includes(q)) ||
        (c.role || '').toLowerCase().includes(q),
    );
  }, [characters, search]);

  const filteredFacts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return facts;
    return facts.filter(
      (f) => f.fact.toLowerCase().includes(q) || (f.category || '').toLowerCase().includes(q),
    );
  }, [facts, search]);

  return (
    <div>
      <div className="d-flex align-items-center justify-content-between gap-2 flex-wrap mb-3">
        <div className="winx-segmented" role="tablist" aria-label="Story intelligence sections">
          {SUB_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={subTab === t.id}
              className={`winx-segmented-btn ${subTab === t.id ? 'is-active' : ''}`}
              onClick={() => setSubTab(t.id)}
            >
              {t.label}
              {t.id === 'continuity' && openIssuesCount > 0 ? ` (${openIssuesCount})` : ''}
              {t.id === 'candidates' && pendingCandidates.length > 0
                ? ` (${pendingCandidates.length})`
                : ''}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="winx-btn winx-btn-secondary winx-btn-sm"
          disabled={runningAnalysis}
          onClick={handleAnalyze}
        >
          <Sparkles size={14} />
          {runningAnalysis ? 'Analyzing…' : 'Analyze Story'}
        </button>
      </div>

      {error && (
        <div className="winx-notice mb-3" role="alert">
          <p className="mb-2">{error}</p>
          <button type="button" className="winx-btn winx-btn-secondary winx-btn-sm" onClick={loadAll}>
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="winx-typing-line py-4">Loading story intelligence…</div>
      ) : (
        <>
          {/* CHARACTERS */}
          {subTab === 'characters' && (
            <div>
              <div className="winx-toolbar">
                <div className="winx-search-box">
                  <Search size={15} />
                  <input
                    type="search"
                    className="winx-input"
                    placeholder="Search characters or aliases…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  className="winx-btn winx-btn-primary winx-btn-sm"
                  onClick={() => {
                    setDraft({ status: 'active' });
                    setCreateModal('character');
                  }}
                >
                  <Plus size={14} />
                  Add Character
                </button>
              </div>

              {filteredChars.length === 0 ? (
                <EmptyState
                  title="No characters yet"
                  description="Add character profiles manually or run Analyze Story to propose candidates from your chapters."
                />
              ) : (
                <div className="winx-list">
                  {filteredChars.map((ch) => (
                    <div key={ch.id} className="winx-list-row">
                      <div className="winx-list-main">
                        <div className="winx-list-title">
                          {ch.name}
                          {ch.aliases?.length > 0 && (
                            <span className="winx-text-muted fw-normal">
                              {' '}
                              ({ch.aliases.join(', ')})
                            </span>
                          )}
                        </div>
                        {ch.description && <p className="winx-list-desc mb-1">{ch.description}</p>}
                        <div className="winx-list-meta">
                          {ch.role && (
                            <>
                              <span>{ch.role}</span>
                              <span className="winx-meta-dot">·</span>
                            </>
                          )}
                          <span className="text-capitalize">{ch.status || 'active'}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="winx-icon-btn winx-icon-btn-sm winx-icon-btn-danger"
                        onClick={async () => {
                          await deleteStoryCharacterApi(ch.id);
                          showToast('Character deleted.');
                          loadAll();
                        }}
                        aria-label="Delete character"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* RELATIONSHIPS */}
          {subTab === 'relationships' && (
            <div>
              <div className="winx-toolbar">
                <span className="winx-list-meta">{relationships.length} relationships</span>
                <button
                  type="button"
                  className="winx-btn winx-btn-primary winx-btn-sm"
                  disabled={characters.length < 2}
                  onClick={() => {
                    setDraft({
                      characterAId: characters[0]?.id || '',
                      characterBId: characters[1]?.id || '',
                      status: 'current',
                    });
                    setCreateModal('relationship');
                  }}
                >
                  <Plus size={14} />
                  Add Relationship
                </button>
              </div>

              {relationships.length === 0 ? (
                <EmptyState
                  title="No character relationships yet"
                  description={
                    characters.length < 2
                      ? 'Add at least two characters first to track their evolving relationships.'
                      : 'Track siblings, rivals, alliances, and relationship changes across your story.'
                  }
                />
              ) : (
                <div className="winx-list">
                  {relationships.map((rel) => (
                    <div key={rel.id} className="winx-list-row">
                      <div className="winx-list-main">
                        <div className="winx-list-title">
                          {charNameById[rel.character_a_id] || 'Character'} ↔{' '}
                          {charNameById[rel.character_b_id] || 'Character'}{' '}
                          <span className="winx-tag ms-1">{rel.relationship_type}</span>
                        </div>
                        {rel.description && <p className="winx-list-desc mb-1">{rel.description}</p>}
                        <div className="winx-list-meta text-capitalize">{rel.status}</div>
                      </div>
                      <button
                        type="button"
                        className="winx-icon-btn winx-icon-btn-sm winx-icon-btn-danger"
                        onClick={async () => {
                          await deleteStoryRelationshipApi(rel.id);
                          showToast('Relationship deleted.');
                          loadAll();
                        }}
                        aria-label="Delete relationship"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TIMELINE */}
          {subTab === 'timeline' && (
            <div>
              <div className="winx-toolbar">
                <span className="winx-list-meta">
                  Chronological order (independent of chapter numbering)
                </span>
                <button
                  type="button"
                  className="winx-btn winx-btn-primary winx-btn-sm"
                  onClick={() => {
                    setDraft({
                      eventType: 'plot_development',
                      datePrecision: 'unknown',
                      status: 'confirmed',
                      chronologicalOrder: events.length + 1,
                    });
                    setCreateModal('event');
                  }}
                >
                  <Plus size={14} />
                  Add Event
                </button>
              </div>

              {events.length === 0 ? (
                <EmptyState
                  title="No timeline events yet"
                  description="Organize plot developments, historical events, and flashbacks in true chronological order."
                />
              ) : (
                <div className="winx-list">
                  {events.map((ev, idx) => (
                    <div key={ev.id} className="winx-list-row">
                      <div className="winx-list-main">
                        <div className="winx-list-title">
                          #{idx + 1} · {ev.title}
                        </div>
                        {ev.description && <p className="winx-list-desc mb-1">{ev.description}</p>}
                        <div className="winx-list-meta">
                          <span>
                            {ev.story_date ? `${ev.story_date} (${ev.date_precision})` : 'Unknown date'}
                          </span>
                          <span className="winx-meta-dot">·</span>
                          <span className="text-capitalize">{ev.status}</span>
                          {ev.location_id && locNameById[ev.location_id] && (
                            <>
                              <span className="winx-meta-dot">·</span>
                              <span>{locNameById[ev.location_id]}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="d-flex align-items-center gap-1 flex-shrink-0">
                        <button
                          type="button"
                          className="winx-icon-btn winx-icon-btn-sm"
                          disabled={idx === 0}
                          onClick={() => handleShiftEventOrder(idx, -1)}
                          aria-label="Move event earlier"
                        >
                          <ArrowUp size={14} />
                        </button>
                        <button
                          type="button"
                          className="winx-icon-btn winx-icon-btn-sm"
                          disabled={idx === events.length - 1}
                          onClick={() => handleShiftEventOrder(idx, 1)}
                          aria-label="Move event later"
                        >
                          <ArrowDown size={14} />
                        </button>
                        <button
                          type="button"
                          className="winx-icon-btn winx-icon-btn-sm winx-icon-btn-danger"
                          onClick={async () => {
                            await deleteStoryEventApi(ev.id);
                            showToast('Event deleted.');
                            loadAll();
                          }}
                          aria-label="Delete event"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* LOCATIONS */}
          {subTab === 'locations' && (
            <div>
              <div className="winx-toolbar">
                <span className="winx-list-meta">{locations.length} locations</span>
                <button
                  type="button"
                  className="winx-btn winx-btn-primary winx-btn-sm"
                  onClick={() => {
                    setDraft({ locationType: 'city', parentLocationId: '' });
                    setCreateModal('location');
                  }}
                >
                  <Plus size={14} />
                  Add Location
                </button>
              </div>

              {locations.length === 0 ? (
                <EmptyState
                  title="No locations yet"
                  description="Organize countries, cities, neighborhoods, and buildings hierarchically."
                />
              ) : (
                <div className="winx-list">
                  {locations.map((loc) => (
                    <div key={loc.id} className="winx-list-row">
                      <div className="winx-list-main">
                        <div className="winx-list-title">
                          {loc.parent_location_id && locNameById[loc.parent_location_id]
                            ? `${locNameById[loc.parent_location_id]} → `
                            : ''}
                          {loc.name}
                        </div>
                        {loc.description && <p className="winx-list-desc mb-1">{loc.description}</p>}
                        <div className="winx-list-meta text-capitalize">{loc.location_type}</div>
                      </div>
                      <button
                        type="button"
                        className="winx-icon-btn winx-icon-btn-sm winx-icon-btn-danger"
                        onClick={async () => {
                          await deleteStoryLocationApi(loc.id);
                          showToast('Location deleted.');
                          loadAll();
                        }}
                        aria-label="Delete location"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* STORY FACTS */}
          {subTab === 'facts' && (
            <div>
              <div className="winx-toolbar">
                <div className="winx-search-box">
                  <Search size={15} />
                  <input
                    type="search"
                    className="winx-input"
                    placeholder="Search story facts…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  className="winx-btn winx-btn-primary winx-btn-sm"
                  onClick={() => {
                    setDraft({ category: 'world_rule' });
                    setCreateModal('fact');
                  }}
                >
                  <Plus size={14} />
                  Add Story Fact
                </button>
              </div>

              {filteredFacts.length === 0 ? (
                <EmptyState
                  title="No story facts yet"
                  description="Record world rules, character abilities, cultural details, and continuity notes."
                />
              ) : (
                <div className="winx-list">
                  {filteredFacts.map((fact) => (
                    <div key={fact.id} className="winx-list-row">
                      <div className="winx-list-main">
                        <p className="winx-notebook-entry">{fact.fact}</p>
                        <div className="winx-list-meta">
                          <span>{fact.category.replace(/_/g, ' ')}</span>
                          <span className="winx-meta-dot">·</span>
                          <span className="text-capitalize">{fact.status}</span>
                          {fact.source_reference && (
                            <>
                              <span className="winx-meta-dot">·</span>
                              <span>{fact.source_reference}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="winx-icon-btn winx-icon-btn-sm winx-icon-btn-danger"
                        onClick={async () => {
                          await deleteStoryFactApi(fact.id);
                          showToast('Story fact deleted.');
                          loadAll();
                        }}
                        aria-label="Delete story fact"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* CONTINUITY */}
          {subTab === 'continuity' && (
            <div>
              <div className="winx-toolbar">
                <span className="winx-list-meta">
                  Reviewable observations — Winx never rewrites chapters automatically.
                </span>
                <button
                  type="button"
                  className="winx-btn winx-btn-primary winx-btn-sm"
                  disabled={runningContinuity}
                  onClick={handleContinuityCheck}
                >
                  <RefreshCw size={14} />
                  {runningContinuity ? 'Checking…' : 'Run Check'}
                </button>
              </div>

              {issues.length === 0 ? (
                <EmptyState
                  title="No continuity observations"
                  description="Run a continuity check to scan timeline order, locations, and story facts for potential mismatches."
                />
              ) : (
                <div className="winx-list">
                  {issues.map((iss) => (
                    <div key={iss.id} className="winx-list-row align-items-start">
                      <div className="winx-list-main">
                        <div className="winx-list-title">{iss.title}</div>
                        <p className="winx-list-desc mb-1">{iss.description}</p>
                        <div className="winx-list-meta">
                          <span className="text-capitalize">{iss.review_status}</span>
                          {iss.conflicting_info && (
                            <>
                              <span className="winx-meta-dot">·</span>
                              <span>{iss.conflicting_info}</span>
                            </>
                          )}
                        </div>
                      </div>
                      {iss.review_status === 'open' && (
                        <div className="d-flex align-items-center gap-1 flex-shrink-0">
                          <button
                            type="button"
                            className="winx-btn winx-btn-secondary winx-btn-sm"
                            onClick={async () => {
                              await updateContinuityIssueApi(iss.id, { reviewStatus: 'resolved' });
                              loadAll();
                            }}
                          >
                            Resolve
                          </button>
                          <button
                            type="button"
                            className="winx-btn winx-btn-ghost winx-btn-sm"
                            onClick={async () => {
                              await updateContinuityIssueApi(iss.id, { reviewStatus: 'intentional' });
                              loadAll();
                            }}
                          >
                            Intentional
                          </button>
                          <button
                            type="button"
                            className="winx-btn winx-btn-ghost winx-btn-sm"
                            onClick={async () => {
                              await updateContinuityIssueApi(iss.id, { reviewStatus: 'dismissed' });
                              loadAll();
                            }}
                          >
                            Dismiss
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* EXTRACTION REVIEW CANDIDATES */}
          {subTab === 'candidates' && (
            <div>
              {pendingCandidates.length === 0 ? (
                <EmptyState
                  title="No pending extraction candidates"
                  description="Click Analyze Story to extract proposed characters, locations, events, and facts from your chapters for review."
                />
              ) : (
                <div className="winx-list">
                  {pendingCandidates.map((cand) => (
                    <div key={cand.id} className="winx-list-row align-items-start">
                      <div className="winx-list-main">
                        <div className="winx-list-title">
                          <span className="winx-tag me-2 text-capitalize">{cand.entity_type}</span>
                          {cand.payload?.name || cand.payload?.title || cand.payload?.fact || 'Candidate'}
                        </div>
                        {cand.source_excerpt && (
                          <p className="winx-list-desc mb-1">&ldquo;{cand.source_excerpt}&rdquo;</p>
                        )}
                        <div className="winx-list-meta">
                          <span>Pending review</span>
                          <span className="winx-meta-dot">·</span>
                          <span>{cand.source_title || cand.source_type}</span>
                          <span className="winx-meta-dot">·</span>
                          <span>{Math.round((cand.confidence ?? 0.75) * 100)}% confidence</span>
                        </div>
                        {cand.duplicate_warning && (
                          <div className="winx-notice mt-2 small">
                            <strong>Possible duplicate:</strong> {cand.duplicate_warning.reason}
                          </div>
                        )}
                      </div>
                      <div className="d-flex align-items-center gap-1 flex-shrink-0">
                        <button
                          type="button"
                          className="winx-btn winx-btn-primary winx-btn-sm"
                          onClick={async () => {
                            try {
                              await approveStoryCandidateApi(cand.id);
                              showToast('Candidate approved into story canon.', 'success');
                              loadAll();
                            } catch (err) {
                              showToast(err?.message || 'Unable to approve candidate.', 'warning');
                            }
                          }}
                        >
                          <Check size={13} />
                          Approve
                        </button>
                        <button
                          type="button"
                          className="winx-icon-btn winx-icon-btn-sm"
                          onClick={async () => {
                            await rejectStoryCandidateApi(cand.id);
                            showToast('Candidate rejected.');
                            loadAll();
                          }}
                          aria-label="Reject candidate"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* CREATE MODAL */}
      <Modal
        isOpen={Boolean(createModal)}
        title={
          createModal === 'character'
            ? 'Add Character'
            : createModal === 'relationship'
              ? 'Add Relationship'
              : createModal === 'event'
                ? 'Add Timeline Event'
                : createModal === 'location'
                  ? 'Add Location'
                  : 'Add Story Fact'
        }
        onClose={() => !saving && setCreateModal(null)}
        footer={
          <>
            <button
              type="button"
              className="winx-btn winx-btn-secondary"
              disabled={saving}
              onClick={() => setCreateModal(null)}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="story-create-form"
              className="winx-btn winx-btn-primary"
              disabled={saving}
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
          </>
        }
      >
        <form id="story-create-form" onSubmit={handleCreateSubmit} className="d-flex flex-column gap-3">
          {createModal === 'character' && (
            <>
              <div>
                <label className="winx-label">Name</label>
                <input
                  type="text"
                  className="winx-input"
                  required
                  value={draft.name || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
                />
              </div>
              <div>
                <label className="winx-label">Aliases (comma-separated)</label>
                <input
                  type="text"
                  className="winx-input"
                  placeholder="e.g., Danny, The Cartographer"
                  value={draft.aliases || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, aliases: e.target.value }))}
                />
              </div>
              <div className="row g-2">
                <div className="col-6">
                  <label className="winx-label">Role</label>
                  <input
                    type="text"
                    className="winx-input"
                    placeholder="Protagonist, Supporting…"
                    value={draft.role || ''}
                    onChange={(e) => setDraft((p) => ({ ...p, role: e.target.value }))}
                  />
                </div>
                <div className="col-6">
                  <label className="winx-label">Status</label>
                  <input
                    type="text"
                    className="winx-input"
                    value={draft.status || 'active'}
                    onChange={(e) => setDraft((p) => ({ ...p, status: e.target.value }))}
                  />
                </div>
              </div>
              <div>
                <label className="winx-label">Description</label>
                <textarea
                  className="winx-textarea"
                  rows={3}
                  value={draft.description || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, description: e.target.value }))}
                />
              </div>
            </>
          )}

          {createModal === 'relationship' && (
            <>
              <div className="row g-2">
                <div className="col-6">
                  <label className="winx-label">Character A</label>
                  <select
                    className="winx-select"
                    value={draft.characterAId || ''}
                    onChange={(e) => setDraft((p) => ({ ...p, characterAId: e.target.value }))}
                  >
                    {characters.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div className="col-6">
                  <label className="winx-label">Character B</label>
                  <select
                    className="winx-select"
                    value={draft.characterBId || ''}
                    onChange={(e) => setDraft((p) => ({ ...p, characterBId: e.target.value }))}
                  >
                    {characters.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="row g-2">
                <div className="col-7">
                  <label className="winx-label">Relationship type</label>
                  <input
                    type="text"
                    className="winx-input"
                    required
                    placeholder="Siblings, Rivals, Allies…"
                    value={draft.relationshipType || ''}
                    onChange={(e) => setDraft((p) => ({ ...p, relationshipType: e.target.value }))}
                  />
                </div>
                <div className="col-5">
                  <label className="winx-label">Status</label>
                  <select
                    className="winx-select"
                    value={draft.status || 'current'}
                    onChange={(e) => setDraft((p) => ({ ...p, status: e.target.value }))}
                  >
                    <option value="current">Current</option>
                    <option value="evolving">Evolving</option>
                    <option value="strained">Strained</option>
                    <option value="past">Past</option>
                    <option value="severed">Severed</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="winx-label">Description</label>
                <textarea
                  className="winx-textarea"
                  rows={3}
                  value={draft.description || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, description: e.target.value }))}
                />
              </div>
            </>
          )}

          {createModal === 'event' && (
            <>
              <div>
                <label className="winx-label">Event title</label>
                <input
                  type="text"
                  className="winx-input"
                  required
                  value={draft.title || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, title: e.target.value }))}
                />
              </div>
              <div className="row g-2">
                <div className="col-6">
                  <label className="winx-label">Story date / relative time</label>
                  <input
                    type="text"
                    className="winx-input"
                    placeholder="e.g., 10 years earlier, Oct 14"
                    value={draft.storyDate || ''}
                    onChange={(e) => setDraft((p) => ({ ...p, storyDate: e.target.value }))}
                  />
                </div>
                <div className="col-6">
                  <label className="winx-label">Date precision</label>
                  <select
                    className="winx-select"
                    value={draft.datePrecision || 'unknown'}
                    onChange={(e) => setDraft((p) => ({ ...p, datePrecision: e.target.value }))}
                  >
                    <option value="unknown">Unknown</option>
                    <option value="relative">Relative</option>
                    <option value="approximate">Approximate</option>
                    <option value="confirmed">Confirmed</option>
                  </select>
                </div>
              </div>
              <div className="row g-2">
                <div className="col-6">
                  <label className="winx-label">Status</label>
                  <select
                    className="winx-select"
                    value={draft.status || 'confirmed'}
                    onChange={(e) => setDraft((p) => ({ ...p, status: e.target.value }))}
                  >
                    <option value="confirmed">Confirmed</option>
                    <option value="flashback">Flashback</option>
                    <option value="draft">Draft</option>
                    <option value="alternate">Alternate</option>
                  </select>
                </div>
                <div className="col-6">
                  <label className="winx-label">Location</label>
                  <select
                    className="winx-select"
                    value={draft.locationId || ''}
                    onChange={(e) => setDraft((p) => ({ ...p, locationId: e.target.value }))}
                  >
                    <option value="">None</option>
                    {locations.map((l) => (
                      <option key={l.id} value={l.id}>{l.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="winx-label">Description</label>
                <textarea
                  className="winx-textarea"
                  rows={3}
                  value={draft.description || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, description: e.target.value }))}
                />
              </div>
            </>
          )}

          {createModal === 'location' && (
            <>
              <div>
                <label className="winx-label">Location name</label>
                <input
                  type="text"
                  className="winx-input"
                  required
                  value={draft.name || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
                />
              </div>
              <div className="row g-2">
                <div className="col-6">
                  <label className="winx-label">Type</label>
                  <input
                    type="text"
                    className="winx-input"
                    placeholder="Country, City, Building…"
                    value={draft.locationType || ''}
                    onChange={(e) => setDraft((p) => ({ ...p, locationType: e.target.value }))}
                  />
                </div>
                <div className="col-6">
                  <label className="winx-label">Parent location</label>
                  <select
                    className="winx-select"
                    value={draft.parentLocationId || ''}
                    onChange={(e) => setDraft((p) => ({ ...p, parentLocationId: e.target.value }))}
                  >
                    <option value="">None (top-level)</option>
                    {locations.map((l) => (
                      <option key={l.id} value={l.id}>{l.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="winx-label">Description</label>
                <textarea
                  className="winx-textarea"
                  rows={3}
                  value={draft.description || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, description: e.target.value }))}
                />
              </div>
            </>
          )}

          {createModal === 'fact' && (
            <>
              <div>
                <label className="winx-label">Category</label>
                <select
                  className="winx-select"
                  value={draft.category || 'world_rule'}
                  onChange={(e) => setDraft((p) => ({ ...p, category: e.target.value }))}
                >
                  <option value="world_rule">World Rule</option>
                  <option value="character_ability">Character Ability</option>
                  <option value="historical_detail">Historical Detail</option>
                  <option value="geography">Geography</option>
                  <option value="technology_limitation">Technology Limitation</option>
                  <option value="cultural_rule">Cultural Rule</option>
                  <option value="continuity_detail">Continuity Detail</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label className="winx-label">Story fact</label>
                <textarea
                  className="winx-textarea"
                  rows={3}
                  required
                  value={draft.fact || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, fact: e.target.value }))}
                />
              </div>
              <div>
                <label className="winx-label">Source reference (optional)</label>
                <input
                  type="text"
                  className="winx-input"
                  placeholder="e.g., Chapter 4"
                  value={draft.sourceReference || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, sourceReference: e.target.value }))}
                />
              </div>
            </>
          )}
        </form>
      </Modal>
    </div>
  );
}
