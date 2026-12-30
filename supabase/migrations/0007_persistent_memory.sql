-- Winx Phase 8: Persistent Memory System (memories, memory_sources, memory_history, RLS)
-- Apply after 0001_initial_schema.sql, 0003_security_policies.sql, 0004_projects.sql,
-- 0005_documents_and_chapters.sql, and 0006_knowledge_and_rag.sql.

-- ============================================================================
-- Track memory extraction watermark on conversations to prevent duplicate runs
-- ============================================================================
alter table public.conversations
  add column if not exists last_memory_extracted_at timestamptz null,
  add column if not exists last_memory_extracted_message_id uuid null;

-- ============================================================================
-- Memories table (separate from Phase 7 knowledge_chunks)
--   - scope_type = 'global'  -> project_id MUST be NULL
--   - scope_type = 'project' -> project_id MUST be NOT NULL
--   - ON DELETE CASCADE on project_id ensures project-scoped memories never
--     leak into global scope if a project is permanently deleted.
-- ============================================================================
create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid null references public.projects (id) on delete cascade,
  scope_type text not null default 'global',
  category text not null default 'general_facts',
  memory_type text not null default 'fact',
  content text not null,
  confidence double precision not null default 0.80,
  evidence_type text not null default 'user_stated',
  status text not null default 'candidate',
  importance integer not null default 3,
  source_summary text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  approved_at timestamptz null,
  rejected_at timestamptz null,
  superseded_by uuid null references public.memories (id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,

  constraint memories_scope_type_check check (scope_type in ('global', 'project')),
  constraint memories_scope_project_consistency check (
    (scope_type = 'global' and project_id is null)
    or (scope_type = 'project' and project_id is not null)
  ),
  constraint memories_category_check check (
    category in (
      'user_preferences',
      'writing_preferences',
      'project_information',
      'character_information',
      'story_continuity',
      'important_decisions',
      'recurring_instructions',
      'general_facts'
    )
  ),
  constraint memories_memory_type_check check (
    memory_type in ('fact', 'preference', 'decision', 'rule', 'continuity', 'instruction')
  ),
  constraint memories_evidence_type_check check (
    evidence_type in ('user_stated', 'user_confirmed', 'ai_inference')
  ),
  constraint memories_status_check check (
    status in ('candidate', 'approved', 'rejected', 'superseded')
  ),
  constraint memories_content_length_check check (
    char_length(btrim(content)) between 1 and 2000
  ),
  constraint memories_confidence_range_check check (
    confidence >= 0.0 and confidence <= 1.0
  ),
  constraint memories_importance_range_check check (
    importance between 1 and 5
  )
);

create index if not exists idx_memories_user_status_scope
  on public.memories (user_id, status, scope_type, project_id, updated_at desc);

create index if not exists idx_memories_user_category
  on public.memories (user_id, category, updated_at desc);

create index if not exists idx_memories_project
  on public.memories (project_id, status, updated_at desc)
  where project_id is not null;

create index if not exists idx_memories_content_fts
  on public.memories using gin (to_tsvector('english', content));

drop trigger if exists trg_memories_set_updated_at on public.memories;
create trigger trg_memories_set_updated_at
  before update on public.memories
  for each row
  execute function public.set_updated_at();

-- ============================================================================
-- Memory Sources table (traceability to original conversation/message/doc)
--   - ON DELETE CASCADE on memory_id ensures permanently deleted memories
--     leave no lingering source excerpts behind.
-- ============================================================================
create table if not exists public.memory_sources (
  id uuid primary key default gen_random_uuid(),
  memory_id uuid not null references public.memories (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  conversation_id uuid null references public.conversations (id) on delete set null,
  message_id uuid null references public.messages (id) on delete set null,
  document_id uuid null references public.documents (id) on delete set null,
  chapter_id uuid null references public.chapters (id) on delete set null,
  source_type text not null default 'conversation',
  source_excerpt text not null default '',
  source_timestamp timestamptz not null default now(),
  created_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb,

  constraint memory_sources_type_check check (
    source_type in ('conversation', 'manual', 'document', 'chapter')
  ),
  constraint memory_sources_excerpt_length_check check (
    char_length(source_excerpt) <= 1000
  )
);

create index if not exists idx_memory_sources_memory
  on public.memory_sources (memory_id, created_at desc);

create index if not exists idx_memory_sources_conversation
  on public.memory_sources (conversation_id)
  where conversation_id is not null;

-- ============================================================================
-- Memory History table (audit trail for creation, approval, edits, conflicts)
--   - ON DELETE CASCADE on memory_id ensures permanently deleted memories
--     do NOT leave deleted private content in historical records.
-- ============================================================================
create table if not exists public.memory_history (
  id uuid primary key default gen_random_uuid(),
  memory_id uuid not null references public.memories (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  action text not null,
  previous_content text null,
  new_content text null,
  previous_status text null,
  new_status text null,
  changed_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb,

  constraint memory_history_action_check check (
    action in ('created', 'approved', 'edited', 'rejected', 'superseded', 'restored')
  )
);

create index if not exists idx_memory_history_memory
  on public.memory_history (memory_id, changed_at desc);

-- ============================================================================
-- Row Level Security (RLS) for memories, memory_sources, memory_history
-- ============================================================================
alter table public.memories enable row level security;
alter table public.memory_sources enable row level security;
alter table public.memory_history enable row level security;

-- memories policies
drop policy if exists "memories_select_own" on public.memories;
create policy "memories_select_own"
  on public.memories
  for select
  using (auth.uid() = user_id);

drop policy if exists "memories_insert_own" on public.memories;
create policy "memories_insert_own"
  on public.memories
  for insert
  with check (
    auth.uid() = user_id
    and (
      project_id is null
      or exists (
        select 1 from public.projects p
        where p.id = project_id and p.user_id = auth.uid()
      )
    )
  );

drop policy if exists "memories_update_own" on public.memories;
create policy "memories_update_own"
  on public.memories
  for update
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and (
      project_id is null
      or exists (
        select 1 from public.projects p
        where p.id = project_id and p.user_id = auth.uid()
      )
    )
  );

drop policy if exists "memories_delete_own" on public.memories;
create policy "memories_delete_own"
  on public.memories
  for delete
  using (auth.uid() = user_id);

-- memory_sources policies
drop policy if exists "memory_sources_select_own" on public.memory_sources;
create policy "memory_sources_select_own"
  on public.memory_sources
  for select
  using (
    auth.uid() = user_id
    and exists (
      select 1 from public.memories m
      where m.id = memory_id and m.user_id = auth.uid()
    )
  );

drop policy if exists "memory_sources_insert_own" on public.memory_sources;
create policy "memory_sources_insert_own"
  on public.memory_sources
  for insert
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.memories m
      where m.id = memory_id and m.user_id = auth.uid()
    )
  );

drop policy if exists "memory_sources_delete_own" on public.memory_sources;
create policy "memory_sources_delete_own"
  on public.memory_sources
  for delete
  using (auth.uid() = user_id);

-- memory_history policies
drop policy if exists "memory_history_select_own" on public.memory_history;
create policy "memory_history_select_own"
  on public.memory_history
  for select
  using (
    auth.uid() = user_id
    and exists (
      select 1 from public.memories m
      where m.id = memory_id and m.user_id = auth.uid()
    )
  );

drop policy if exists "memory_history_insert_own" on public.memory_history;
create policy "memory_history_insert_own"
  on public.memory_history
  for insert
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.memories m
      where m.id = memory_id and m.user_id = auth.uid()
    )
  );

drop policy if exists "memory_history_delete_own" on public.memory_history;
create policy "memory_history_delete_own"
  on public.memory_history
  for delete
  using (auth.uid() = user_id);
