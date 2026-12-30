-- Winx Phase 10: Writing Intelligence and Story Organization
-- Apply after 0001_initial_schema.sql through 0008_personalization_and_instructions.sql.
-- All story intelligence entities belong strictly to a single project and owner.

-- ============================================================================
-- 1. Characters table
-- ============================================================================
create table if not exists public.story_characters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  name text not null,
  aliases text[] not null default '{}'::text[],
  role text not null default '',
  description text not null default '',
  personality text not null default '',
  background text not null default '',
  appearance text not null default '',
  status text not null default 'active',
  first_appearance_chapter_id uuid null references public.chapters (id) on delete set null,
  last_appearance_chapter_id uuid null references public.chapters (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb,

  constraint story_characters_name_len check (char_length(btrim(name)) between 1 and 160),
  constraint story_characters_role_len check (char_length(role) <= 80),
  constraint story_characters_status_len check (char_length(status) <= 60)
);

create index if not exists idx_story_characters_project
  on public.story_characters (user_id, project_id, name asc);

drop trigger if exists trg_story_characters_updated_at on public.story_characters;
create trigger trg_story_characters_updated_at
  before update on public.story_characters
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 2. Locations table (hierarchical via parent_location_id)
-- ============================================================================
create table if not exists public.story_locations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  name text not null,
  location_type text not null default 'location',
  description text not null default '',
  parent_location_id uuid null references public.story_locations (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb,

  constraint story_locations_name_len check (char_length(btrim(name)) between 1 and 160),
  constraint story_locations_no_self_parent check (parent_location_id is null or parent_location_id <> id)
);

create index if not exists idx_story_locations_project
  on public.story_locations (user_id, project_id, name asc);

drop trigger if exists trg_story_locations_updated_at on public.story_locations;
create trigger trg_story_locations_updated_at
  before update on public.story_locations
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 3. Story Events table (chronological order decoupled from chapter order)
-- ============================================================================
create table if not exists public.story_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  title text not null,
  description text not null default '',
  event_type text not null default 'plot_development',
  story_date text not null default '',
  date_precision text not null default 'unknown',
  chronological_order integer not null default 0,
  chapter_id uuid null references public.chapters (id) on delete set null,
  location_id uuid null references public.story_locations (id) on delete set null,
  participant_character_ids uuid[] not null default '{}'::uuid[],
  status text not null default 'confirmed',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb,

  constraint story_events_title_len check (char_length(btrim(title)) between 1 and 200),
  constraint story_events_type_check check (
    event_type in (
      'character_event',
      'plot_development',
      'conflict',
      'discovery',
      'death',
      'relationship_change',
      'historical',
      'other'
    )
  ),
  constraint story_events_precision_check check (
    date_precision in ('confirmed', 'approximate', 'relative', 'unknown')
  ),
  constraint story_events_status_check check (
    status in ('confirmed', 'draft', 'flashback', 'alternate')
  )
);

create index if not exists idx_story_events_project_chrono
  on public.story_events (user_id, project_id, chronological_order asc, created_at asc);

drop trigger if exists trg_story_events_updated_at on public.story_events;
create trigger trg_story_events_updated_at
  before update on public.story_events
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 4. Character Relationships table (supports evolving & historical dynamics)
-- ============================================================================
create table if not exists public.story_character_relationships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  character_a_id uuid not null references public.story_characters (id) on delete cascade,
  character_b_id uuid not null references public.story_characters (id) on delete cascade,
  relationship_type text not null,
  description text not null default '',
  status text not null default 'current',
  source_reference text not null default '',
  chapter_id uuid null references public.chapters (id) on delete set null,
  event_id uuid null references public.story_events (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb,

  constraint story_relationships_distinct_chars check (character_a_id <> character_b_id),
  constraint story_relationships_type_len check (char_length(btrim(relationship_type)) between 1 and 80),
  constraint story_relationships_status_check check (
    status in ('current', 'past', 'evolving', 'strained', 'severed')
  )
);

create index if not exists idx_story_relationships_project
  on public.story_character_relationships (user_id, project_id, updated_at desc);

drop trigger if exists trg_story_relationships_updated_at on public.story_character_relationships;
create trigger trg_story_relationships_updated_at
  before update on public.story_character_relationships
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 5. Story Facts table (world rules, abilities, history, continuity facts)
-- ============================================================================
create table if not exists public.story_facts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  category text not null default 'continuity_detail',
  subject_type text not null default 'project',
  subject_id uuid null,
  fact text not null,
  status text not null default 'approved',
  confidence double precision not null default 1.0,
  evidence_type text not null default 'user_stated',
  source_reference text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb,

  constraint story_facts_fact_len check (char_length(btrim(fact)) between 1 and 2000),
  constraint story_facts_category_check check (
    category in (
      'world_rule',
      'character_ability',
      'historical_detail',
      'geography',
      'technology_limitation',
      'cultural_rule',
      'continuity_detail',
      'other'
    )
  ),
  constraint story_facts_subject_type_check check (
    subject_type in ('project', 'character', 'location', 'event', 'relationship')
  ),
  constraint story_facts_status_check check (
    status in ('approved', 'candidate', 'rejected', 'superseded')
  ),
  constraint story_facts_evidence_check check (
    evidence_type in ('user_stated', 'user_confirmed', 'source_extracted', 'ai_inference')
  ),
  constraint story_facts_confidence_check check (confidence >= 0.0 and confidence <= 1.0)
);

create index if not exists idx_story_facts_project
  on public.story_facts (user_id, project_id, status, category, updated_at desc);

drop trigger if exists trg_story_facts_updated_at on public.story_facts;
create trigger trg_story_facts_updated_at
  before update on public.story_facts
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 6. Reusable Source References table (never fabricated)
-- ============================================================================
create table if not exists public.story_source_references (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  entity_type text not null,
  entity_id uuid not null,
  document_id uuid null references public.documents (id) on delete set null,
  chapter_id uuid null references public.chapters (id) on delete set null,
  conversation_id uuid null references public.conversations (id) on delete set null,
  message_id uuid null references public.messages (id) on delete set null,
  source_excerpt text not null default '',
  created_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb,

  constraint story_source_refs_entity_check check (
    entity_type in ('character', 'relationship', 'event', 'location', 'fact', 'continuity_issue')
  ),
  constraint story_source_refs_excerpt_len check (char_length(source_excerpt) <= 1000)
);

create index if not exists idx_story_source_refs_entity
  on public.story_source_references (user_id, project_id, entity_type, entity_id);

-- ============================================================================
-- 7. Continuity Issues table (evidence-based reviewable observations)
-- ============================================================================
create table if not exists public.story_continuity_issues (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  title text not null,
  description text not null,
  issue_type text not null default 'other',
  entity_type text not null default 'project',
  entity_id uuid null,
  conflicting_info text not null default '',
  source_reference text not null default '',
  confidence double precision not null default 0.7,
  review_status text not null default 'open',
  resolution_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb,

  constraint story_continuity_status_check check (
    review_status in ('open', 'resolved', 'intentional', 'dismissed')
  ),
  constraint story_continuity_confidence_check check (confidence >= 0.0 and confidence <= 1.0)
);

create index if not exists idx_story_continuity_project
  on public.story_continuity_issues (user_id, project_id, review_status, updated_at desc);

drop trigger if exists trg_story_continuity_updated_at on public.story_continuity_issues;
create trigger trg_story_continuity_updated_at
  before update on public.story_continuity_issues
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 8. AI Story Analysis Candidates table (pending review before becoming canon)
-- ============================================================================
create table if not exists public.story_analysis_candidates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  entity_type text not null,
  payload jsonb not null default '{}'::jsonb,
  duplicate_warning jsonb null,
  source_type text not null default 'chapter',
  source_id uuid null,
  source_title text not null default '',
  source_excerpt text not null default '',
  confidence double precision not null default 0.75,
  evidence_type text not null default 'source_extracted',
  review_status text not null default 'pending',
  approved_entity_id uuid null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint story_candidates_entity_check check (
    entity_type in ('character', 'relationship', 'event', 'location', 'fact')
  ),
  constraint story_candidates_source_check check (
    source_type in ('chapter', 'document', 'conversation')
  ),
  constraint story_candidates_review_check check (
    review_status in ('pending', 'approved', 'rejected')
  ),
  constraint story_candidates_confidence_check check (confidence >= 0.0 and confidence <= 1.0)
);

create index if not exists idx_story_candidates_project
  on public.story_analysis_candidates (user_id, project_id, review_status, created_at desc);

drop trigger if exists trg_story_candidates_updated_at on public.story_analysis_candidates;
create trigger trg_story_candidates_updated_at
  before update on public.story_analysis_candidates
  for each row execute function public.set_updated_at();

-- ============================================================================
-- Row Level Security (RLS) — strictly owner-only + verified project ownership
-- ============================================================================
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'story_characters',
    'story_locations',
    'story_events',
    'story_character_relationships',
    'story_facts',
    'story_source_references',
    'story_continuity_issues',
    'story_analysis_candidates'
  ]
  loop
    execute format('alter table public.%I enable row level security', tbl);

    execute format('drop policy if exists "%s_select_own" on public.%I', tbl, tbl);
    execute format(
      'create policy "%s_select_own" on public.%I for select using (auth.uid() = user_id)',
      tbl, tbl
    );

    execute format('drop policy if exists "%s_insert_own" on public.%I', tbl, tbl);
    execute format(
      'create policy "%s_insert_own" on public.%I for insert with check (auth.uid() = user_id and exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid()))',
      tbl, tbl
    );

    execute format('drop policy if exists "%s_update_own" on public.%I', tbl, tbl);
    execute format(
      'create policy "%s_update_own" on public.%I for update using (auth.uid() = user_id) with check (auth.uid() = user_id and exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid()))',
      tbl, tbl
    );

    execute format('drop policy if exists "%s_delete_own" on public.%I', tbl, tbl);
    execute format(
      'create policy "%s_delete_own" on public.%I for delete using (auth.uid() = user_id)',
      tbl, tbl
    );
  end loop;
end $$;
