// Phase 1 mock data & mock assistant response generator.
// No database persistence or external AI API calls happen in Phase 1.

export const MOCK_MODELS = [
  {
    id: 'gpt-4o',
    name: 'GPT-4o',
    provider: 'OpenAI',
    context: '128k',
    tag: 'Balanced',
  },
  {
    id: 'claude-3-7-sonnet',
    name: 'Claude 3.7 Sonnet',
    provider: 'Anthropic',
    context: '200k',
    tag: 'Long-form writing',
  },
  {
    id: 'gemini-2-5-pro',
    name: 'Gemini 2.5 Pro',
    provider: 'Google',
    context: '1M',
    tag: 'Large context',
  },
  {
    id: 'llama-3-3-70b',
    name: 'Llama 3.3 70B',
    provider: 'Groq',
    context: '128k',
    tag: 'Fast draft',
  },
];

export const SUGGESTED_PROMPTS = [
  {
    title: 'Outline a new chapter',
    description: 'Draft a 5-beat scene outline with rising tension and a cliffhanger.',
    prompt:
      'Help me outline Chapter 14 where Elena confronts the archivist in the flooded observatory. Keep the pacing tight and atmospheric.',
  },
  {
    title: 'Check story continuity',
    description: 'Spot timeline contradictions or character detail mismatches.',
    prompt:
      'Review how a character could travel from the northern coast to the capital in three days without breaking our established travel rules.',
  },
  {
    title: 'Refine dialogue voice',
    description: 'Tighten a scene so each speaker sounds distinct and natural.',
    prompt:
      'Give me three ways to sharpen dialogue between two reluctant allies who are hiding different motives.',
  },
  {
    title: 'Organize research notes',
    description: 'Turn scattered ideas into structured lore and reference entries.',
    prompt:
      'Structure a concise worldbuilding brief for a maritime trade guild that controls lighthouses and shipping tariffs.',
  },
];

export const INITIAL_PROJECTS = [
  {
    id: 'proj-glass-meridian',
    name: 'The Glass Meridian',
    description:
      'Primary speculative fiction manuscript set in a tidal archipelago where cartographers map shifting sea-glass currents.',
    category: 'Novel',
    updatedAt: 'Today, 11:20 AM',
    instructions:
      'Maintain close third-person POV for Elena Vance. Favor atmospheric sensory details over exposition. Never invent canon dates without flagging them as suggestions.',
  },
  {
    id: 'proj-worldbuilding',
    name: 'Archipelago Lore & Research',
    description:
      'Reference notes on maritime navigation, historical trade leagues, weather patterns, and character lineages.',
    category: 'Research',
    updatedAt: 'Yesterday',
    instructions:
      'Present answers as structured bullet points with clear headings. Distinguish confirmed canon notes from open brainstorming ideas.',
  },
  {
    id: 'proj-short-stories',
    name: 'Winter Anthology Drafts',
    description:
      'Collection of standalone short stories exploring memory, lighthouses, and quiet coastal towns.',
    category: 'Short Fiction',
    updatedAt: '3 days ago',
    instructions:
      'Keep prose lyrical yet restrained. Target 2,500–4,000 words per piece with grounded endings.',
  },
];

export const INITIAL_CONVERSATIONS = [
  {
    id: 'conv-chapter-12-pacing',
    title: 'Chapter 12 pacing and reveal',
    projectId: 'proj-glass-meridian',
    updatedAt: '10:42 AM',
    archived: false,
    messages: [
      {
        id: 'msg-1',
        role: 'user',
        content:
          'In Chapter 12, Elena discovers the missing meridian chart inside the harbor bell tower. The midpoint feels slightly rushed—how can I build more tension before she opens the brass tube?',
        timestamp: '10:40 AM',
      },
      {
        id: 'msg-2',
        role: 'assistant',
        model: 'Claude 3.7 Sonnet',
        content:
          'Here are three focused ways to stretch the tension before the reveal without slowing the chapter down:\n\n1. Delay through physical obstacle: Have the bell tower’s salt-rusted hatch jam just as the harbor watch bells begin their quarter-hour chime, forcing Elena to work in the narrow window of noise.\n2. Plant a false expectation: Let her assume the tube holds a coded ledger from the Guild—so when unrolled glass-ink coordinates spill out instead, the surprise lands harder.\n3. Anchor the stakes in the environment: Show the tide already rising over the causeway below, reminding the reader that every extra minute spent deciphering the chart risks cutting off her exit.\n\nIf you share the draft opening of the bell tower scene, I can mark exact beat transitions.',
        timestamp: '10:41 AM',
      },
    ],
  },
  {
    id: 'conv-guild-tariffs',
    title: 'Maritime guild tariff structure',
    projectId: 'proj-worldbuilding',
    updatedAt: 'Yesterday',
    archived: false,
    messages: [
      {
        id: 'msg-3',
        role: 'user',
        content:
          'Summarize a believable tariff system for a guild that maintains coastal lighthouses across twelve islands.',
        timestamp: 'Yesterday, 4:15 PM',
      },
      {
        id: 'msg-4',
        role: 'assistant',
        model: 'GPT-4o',
        content:
          'A grounded three-tier tariff model keeps the economics clear and politically interesting:\n\n• Beacon Levy (flat hull fee): Charged per vessel based on tonnage whenever a ship enters a protected channel.\n• Storm Surcharge (seasonal): Doubled during autumn gale months to fund oil reserves and signal crews.\n• Charter Exemptions: Diplomatic couriers and grain ships pay reduced rates, creating a natural smuggling loophole where merchants disguise luxury cargo as grain.\n\nThis structure gives you immediate narrative friction between outer-island captains and the central guild council.',
        timestamp: 'Yesterday, 4:16 PM',
      },
    ],
  },
  {
    id: 'conv-writing-routine',
    title: 'Daily revision checklist',
    projectId: null,
    updatedAt: 'Dec 27',
    archived: false,
    messages: [
      {
        id: 'msg-5',
        role: 'user',
        content:
          'Give me a lightweight 4-step revision pass I can run after finishing a first-draft chapter.',
        timestamp: 'Dec 27, 9:10 AM',
      },
      {
        id: 'msg-6',
        role: 'assistant',
        model: 'Gemini 2.5 Pro',
        content:
          'A fast, repeatable 4-step chapter revision pass:\n\n1. Scene goal & turn: Verify what the POV character wants on page one and how their situation changes by the final line.\n2. Continuity check: Confirm time of day, weather, injuries, and items carried match the prior chapter.\n3. Dialogue trim: Cut throat-clearing greetings and let characters answer slightly sideways.\n4. Rhythm read: Read the opening and closing paragraphs aloud to catch flat cadence or repeated words.',
        timestamp: 'Dec 27, 9:11 AM',
      },
    ],
  },
];

export const INITIAL_DOCUMENTS = [
  {
    id: 'doc-ch-01',
    title: 'Chapter 01 — Low Tide at Oakhaven.md',
    projectId: 'proj-glass-meridian',
    type: 'Chapter',
    format: 'Markdown',
    wordCount: 3420,
    size: '24 KB',
    updatedAt: 'Today, 9:15 AM',
    status: 'Mock ready',
  },
  {
    id: 'doc-ch-12',
    title: 'Chapter 12 — The Harbor Bell Tower.md',
    projectId: 'proj-glass-meridian',
    type: 'Chapter',
    format: 'Markdown',
    wordCount: 4180,
    size: '29 KB',
    updatedAt: 'Today, 10:30 AM',
    status: 'Mock ready',
  },
  {
    id: 'doc-lore-guild',
    title: 'Lighthouse Guild Charter & Trade Routes.pdf',
    projectId: 'proj-worldbuilding',
    type: 'Research',
    format: 'PDF',
    wordCount: 2850,
    size: '410 KB',
    updatedAt: 'Yesterday',
    status: 'Mock ready',
  },
  {
    id: 'doc-cast-sheet',
    title: 'Character Dossiers — Main Cast.docx',
    projectId: 'proj-glass-meridian',
    type: 'Reference',
    format: 'DOCX',
    wordCount: 1940,
    size: '68 KB',
    updatedAt: 'Dec 26',
    status: 'Mock ready',
  },
  {
    id: 'doc-anthology-01',
    title: 'Salt & Lanterns (Draft 2).txt',
    projectId: 'proj-short-stories',
    type: 'Draft',
    format: 'TXT',
    wordCount: 3110,
    size: '19 KB',
    updatedAt: 'Dec 24',
    status: 'Mock ready',
  },
];

export const INITIAL_MEMORIES = [
  {
    id: 'mem-1',
    content: 'Prefer concise, structured feedback before line-by-line prose rewrites.',
    category: 'Writing Style',
    scope: 'global',
    projectId: null,
    source: 'Manual entry',
    updatedAt: 'Today',
  },
  {
    id: 'mem-2',
    content: 'Use American English spelling and avoid overly purple prose or melodramatic clichés.',
    category: 'Preferences',
    scope: 'global',
    projectId: null,
    source: 'Manual entry',
    updatedAt: 'Yesterday',
  },
  {
    id: 'mem-3',
    content: 'Elena Vance is left-handed and carries her grandfather’s brass astrolabe in her coat lining.',
    category: 'Character Canon',
    scope: 'project',
    projectId: 'proj-glass-meridian',
    source: 'Chapter 01 notes',
    updatedAt: 'Dec 27',
  },
  {
    id: 'mem-4',
    content: 'Crossing the northern strait takes at least four days by cutter unless the autumn current shifts.',
    category: 'Worldbuilding',
    scope: 'project',
    projectId: 'proj-worldbuilding',
    source: 'Lore brief',
    updatedAt: 'Dec 25',
  },
];

export const INITIAL_NOTIFICATIONS = [
  {
    id: 'notif-1',
    title: 'Phase 1 UI Preview Active',
    message: 'All conversations, projects, documents, and memories currently run on local mock state.',
    time: 'Just now',
    read: false,
  },
  {
    id: 'notif-2',
    title: 'Backend Health Endpoint Ready',
    message: 'Express API health check is available at /api/health. Live AI and database sync arrive in later phases.',
    time: 'Today',
    read: false,
  },
  {
    id: 'notif-3',
    title: 'Theme Switching Enabled',
    message: 'Switch between dark and light mode from the header or Settings page.',
    time: 'Today',
    read: true,
  },
];

export const INITIAL_PERSONALIZATION = {
  customInstructions:
    'Act as a sharp editorial partner for long-form fiction and technical planning. Prioritize clarity, concrete examples, and continuity awareness.',
  responseStyle: 'Balanced & Structured',
  responseLength: 'Medium',
  writingTone: 'Atmospheric & Grounded',
  avoidCliches: true,
  citeSources: true,
  autoMemoryProposals: false,
};

export const INITIAL_SETTINGS = {
  selectedModel: 'claude-3-7-sonnet',
  compactMode: false,
  sendOnEnter: true,
  showTimestamps: true,
};

export function formatTimeNow() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function generateMockAssistantReply(userText, modelName, variantIndex = 0) {
  const snippet = userText.trim().slice(0, 90);
  const ellipsis = userText.trim().length > 90 ? '…' : '';

  const variants = [
    `[Mock ${modelName} response — Phase 1 UI preview]\n\nI received your prompt: "${snippet}${ellipsis}"\n\nHere is a structured starting point:\n• Core focus: Break the goal into 2–3 concrete beats or questions so each step stays sharp.\n• Next refinement: Once real AI providers and retrieval are connected in later phases, Winx will pull relevant chapters, project instructions, and saved memories into this response automatically.\n\nWould you like to expand on one specific angle or test another prompt?`,
    `[Mock ${modelName} regeneration — Phase 1 UI preview]\n\nLooking at "${snippet}${ellipsis}" from a slightly tighter angle:\n\n1. Clarify the immediate objective and constraints.\n2. Highlight any key details that should remain consistent across scenes or sessions.\n3. Draft a concise version first, then layer in voice and texture.\n\nNote: This is a simulated local reply to demonstrate the chat interface and regenerate flow.`,
  ];

  return variants[variantIndex % variants.length];
}
