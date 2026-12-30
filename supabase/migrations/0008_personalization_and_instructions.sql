-- Winx Phase 9: Personalization Settings, Global Custom Instructions & Project Instructions Toggle
-- Apply after 0001_initial_schema.sql, 0003_security_policies.sql, 0004_projects.sql,
-- 0005_documents_and_chapters.sql, 0006_knowledge_and_rag.sql, and 0007_persistent_memory.sql.

-- ============================================================================
-- 1. Extend existing Phase 5 projects table with instructions_enabled toggle
--    (reuses public.projects.instructions without duplicating data)
-- ============================================================================
alter table public.projects
  add column if not exists instructions_enabled boolean not null default true;

-- ============================================================================
-- 2. Global Personalization Settings (one row per owner; nullable preferences
--    allow unset values with sensible runtime defaults)
-- ============================================================================
create table if not exists public.user_personalization_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  preferred_language text null,
  response_length text null,
  communication_style text null,
  response_tone text null,
  formatting_preference text null,
  explanation_detail text null,
  technical_language_preference text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb,

  constraint ups_preferred_language_len check (
    preferred_language is null or char_length(btrim(preferred_language)) between 1 and 60
  ),
  constraint ups_response_length_check check (
    response_length is null or response_length in ('concise', 'balanced', 'detailed')
  ),
  constraint ups_communication_style_check check (
    communication_style is null
    or communication_style in ('casual', 'professional', 'conversational', 'academic', 'friendly')
  ),
  constraint ups_response_tone_check check (
    response_tone is null
    or response_tone in ('neutral', 'friendly', 'formal', 'encouraging', 'direct')
  ),
  constraint ups_formatting_preference_check check (
    formatting_preference is null
    or formatting_preference in ('paragraphs', 'structured', 'minimal', 'detailed_structured')
  ),
  constraint ups_explanation_detail_check check (
    explanation_detail is null or explanation_detail in ('simple', 'moderate', 'advanced')
  ),
  constraint ups_technical_language_check check (
    technical_language_preference is null
    or technical_language_preference in ('avoid', 'appropriate', 'prefer_technical')
  )
);

drop trigger if exists trg_ups_set_updated_at on public.user_personalization_settings;
create trigger trg_ups_set_updated_at
  before update on public.user_personalization_settings
  for each row
  execute function public.set_updated_at();

-- ============================================================================
-- 3. Global Custom Instructions (separate from personalization settings & memory)
-- ============================================================================
create table if not exists public.user_custom_instructions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  instructions text not null default '',
  is_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb,

  constraint uci_instructions_length_check check (char_length(instructions) <= 8000)
);

drop trigger if exists trg_uci_set_updated_at on public.user_custom_instructions;
create trigger trg_uci_set_updated_at
  before update on public.user_custom_instructions
  for each row
  execute function public.set_updated_at();

-- ============================================================================
-- 4. Row Level Security (RLS) — strictly owner-only access
-- ============================================================================
alter table public.user_personalization_settings enable row level security;
alter table public.user_custom_instructions enable row level security;

drop policy if exists "ups_select_own" on public.user_personalization_settings;
create policy "ups_select_own"
  on public.user_personalization_settings
  for select
  using (auth.uid() = user_id);

drop policy if exists "ups_insert_own" on public.user_personalization_settings;
create policy "ups_insert_own"
  on public.user_personalization_settings
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "ups_update_own" on public.user_personalization_settings;
create policy "ups_update_own"
  on public.user_personalization_settings
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "ups_delete_own" on public.user_personalization_settings;
create policy "ups_delete_own"
  on public.user_personalization_settings
  for delete
  using (auth.uid() = user_id);

drop policy if exists "uci_select_own" on public.user_custom_instructions;
create policy "uci_select_own"
  on public.user_custom_instructions
  for select
  using (auth.uid() = user_id);

drop policy if exists "uci_insert_own" on public.user_custom_instructions;
create policy "uci_insert_own"
  on public.user_custom_instructions
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "uci_update_own" on public.user_custom_instructions;
create policy "uci_update_own"
  on public.user_custom_instructions
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "uci_delete_own" on public.user_custom_instructions;
create policy "uci_delete_own"
  on public.user_custom_instructions
  for delete
  using (auth.uid() = user_id);
