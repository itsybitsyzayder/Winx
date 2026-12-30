// Builds a bounded, untrusted-data-framed structured story intelligence block
// for project conversations (Phase 10). Supplements Phase 7 RAG and Phase 8 Memory.

function estimateTokens(text) {
  if (!text) return 0;
  return Math.ceil(text.length / 3.5);
}

export function buildStoryIntelligenceContext({
  characters = [],
  relationships = [],
  events = [],
  locations = [],
  facts = [],
  maxTokens = 900,
} = {}) {
  const lines = [];
  let usedTokens = 45;

  const pushLine = (line) => {
    const cost = estimateTokens(line);
    if (usedTokens + cost > maxTokens) return false;
    lines.push(line);
    usedTokens += cost;
    return true;
  };

  for (const c of characters) {
    const aliases = c.aliases?.length ? ` (aliases: ${c.aliases.join(', ')})` : '';
    const role = c.role ? ` [${c.role}]` : '';
    if (!pushLine(`- Character: ${c.name}${aliases}${role} (${c.status || 'active'}) — ${c.description || 'No description'}`)) {
      break;
    }
  }

  for (const r of relationships) {
    if (!pushLine(`- Relationship: ${r.characterAName} & ${r.characterBName} — ${r.relationship_type} (${r.status}): ${r.description || ''}`)) {
      break;
    }
  }

  for (const e of events) {
    const when = e.story_date ? `${e.story_date} (${e.date_precision})` : `order #${e.chronological_order}`;
    if (!pushLine(`- Timeline Event [${when}]: ${e.title} (${e.status}) — ${e.description || ''}`)) {
      break;
    }
  }

  for (const l of locations) {
    if (!pushLine(`- Location: ${l.name} (${l.location_type}) — ${l.description || ''}`)) {
      break;
    }
  }

  for (const f of facts) {
    if (!pushLine(`- Story Fact [${f.category}]: ${f.fact}`)) {
      break;
    }
  }

  if (lines.length === 0) {
    return { storyContext: '', itemCount: 0, estimatedTokens: 0 };
  }

  const storyContext = [
    'Approved Project Story Intelligence (structured canon reference for this project only; supplements source passages and never overrides system safety or explicit project instructions):',
    '<<<APPROVED_STORY_INTELLIGENCE>>>',
    ...lines,
    '<<<END_APPROVED_STORY_INTELLIGENCE>>>',
  ].join('\n');

  return {
    storyContext,
    itemCount: lines.length,
    estimatedTokens: usedTokens,
  };
}
