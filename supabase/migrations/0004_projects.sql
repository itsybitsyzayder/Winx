-- Winx Phase 5: Projects, Project-Specific Instructions, and Conversation Relationship
-- Apply after 0001_initial_schema.sql and 0003_security_policies.sql.

-- ============================================================================
-- Projects table
-- ============================================================================
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  description text not null default '',
  instructions text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz null,
  metadata jsonb not null default '{}'::jsonb,

  constraint projects_name_not_empty check (char_length(btrim(name)) between 1 and 120),
  constraint projects_description_length check (char_length(description) <= 1000),
  constraint projects_instructions_length check (char_length(instructions) <= 16000)
);

create index if not exists idx_projects_user_updated
  on public.projects (user_id, updated_at desc);

create index if not exists idx_projects_user_archived_updated
  on public.projects (user_id, archived_at, updated_at desc);

drop trigger if exists trg_projects_set_updated_at on public.projects;
create trigger trg_projects_set_updated_at
  before update on public.projects
  for each row
  execute function public.set_updated_at();

-- ============================================================================
-- Extend conversations with optional project_id (ON DELETE SET NULL preserves
-- existing conversations when a project is deleted).
-- ============================================================================
alter table public.conversations
  add column if not exists project_id uuid null references public.projects (id) on delete set null;

create index if not exists idx_conversations_user_project_activity
  on public.conversations (user_id, project_id, last_message_at desc);

-- ============================================================================
-- Row Level Security (RLS) for projects
-- ============================================================================
alter table public.projects enable row level security;

drop policy if exists "projects_select_own" on public.projects;
create policy "projects_select_own"
  on public.projects
  for select
  using (auth.uid() = user_id);

drop policy if exists "projects_insert_own" on public.projects;
create policy "projects_insert_own"
  on public.projects
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "projects_update_own" on public.projects;
create policy "projects_update_own"
  on public.projects
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "projects_delete_own" on public.projects;
create policy "projects_delete_own"
  on public.projects
  for delete
  using (auth.uid() = user_id);

-- ============================================================================
-- Strengthen conversation INSERT/UPDATE policies so project_id can only
-- reference a project owned by auth.uid() (or NULL for general conversations).
-- ============================================================================
drop policy if exists "conversations_insert_own" on public.conversations;
create policy "conversations_insert_own"
  on public.conversations
  for insert
  with check (
    auth.uid() = user_id
    and (
      project_id is null
      or exists (
        select 1
        from public.projects p
        where p.id = project_id
          and p.user_id = auth.uid()
      )
    )
  );

drop policy if exists "conversations_update_own" on public.conversations;
create policy "conversations_update_own"
  on public.conversations
  for update
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and (
      project_id is null
      or exists (
        select 1
        from public.projects p
        where p.id = project_id
          and p.user_id = auth.uid()
      )
    )
  );
