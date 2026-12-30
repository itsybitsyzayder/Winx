-- Winx Phase 6: Documents, Chapters, RLS Policies, and Private Storage Bucket
-- Apply after 0001_initial_schema.sql, 0003_security_policies.sql, and 0004_projects.sql.

-- ============================================================================
-- Documents table (uploaded files + directly created Winx text/Markdown docs)
-- ============================================================================
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- ON DELETE SET NULL preserves documents in the global library if a project is deleted.
  project_id uuid null references public.projects (id) on delete set null,
  title text not null,
  description text not null default '',
  document_type text not null default 'Document',
  file_name text null,
  file_extension text null,
  mime_type text null,
  file_size bigint null,
  storage_path text null,
  source_type text not null default 'uploaded',
  extracted_text text not null default '',
  word_count integer not null default 0,
  processing_status text not null default 'pending',
  processing_error text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb,

  constraint documents_title_length check (char_length(btrim(title)) between 1 and 200),
  constraint documents_description_length check (char_length(description) <= 1000),
  constraint documents_source_type_check check (source_type in ('uploaded', 'created')),
  constraint documents_processing_status_check check (
    processing_status in ('pending', 'processing', 'completed', 'failed', 'not_required')
  ),
  constraint documents_file_size_nonneg check (file_size is null or file_size >= 0),
  constraint documents_word_count_nonneg check (word_count >= 0)
);

create index if not exists idx_documents_user_updated
  on public.documents (user_id, updated_at desc);

create index if not exists idx_documents_user_project_updated
  on public.documents (user_id, project_id, updated_at desc);

create index if not exists idx_documents_title_search
  on public.documents using gin (to_tsvector('english', title || ' ' || description));

drop trigger if exists trg_documents_set_updated_at on public.documents;
create trigger trg_documents_set_updated_at
  before update on public.documents
  for each row
  execute function public.set_updated_at();

-- ============================================================================
-- Chapters table (long-form ordered chapter collections belonging to a project)
-- ============================================================================
create table if not exists public.chapters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- ON DELETE RESTRICT prevents accidentally wiping chapters when deleting a project;
  -- chapters must be explicitly removed first.
  project_id uuid not null references public.projects (id) on delete restrict,
  title text not null,
  chapter_number integer not null default 1,
  content text not null default '',
  sort_order integer not null default 0,
  word_count integer not null default 0,
  status text not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb,

  constraint chapters_title_length check (char_length(btrim(title)) between 1 and 200),
  constraint chapters_number_positive check (chapter_number >= 0),
  constraint chapters_sort_order_nonneg check (sort_order >= 0),
  constraint chapters_word_count_nonneg check (word_count >= 0),
  constraint chapters_status_check check (status in ('draft', 'revised', 'final'))
);

create index if not exists idx_chapters_project_order
  on public.chapters (project_id, sort_order asc, chapter_number asc, created_at asc);

create index if not exists idx_chapters_user_project
  on public.chapters (user_id, project_id);

create index if not exists idx_chapters_title_search
  on public.chapters using gin (to_tsvector('english', title));

drop trigger if exists trg_chapters_set_updated_at on public.chapters;
create trigger trg_chapters_set_updated_at
  before update on public.chapters
  for each row
  execute function public.set_updated_at();

-- ============================================================================
-- Row Level Security (RLS) for documents
-- ============================================================================
alter table public.documents enable row level security;

drop policy if exists "documents_select_own" on public.documents;
create policy "documents_select_own"
  on public.documents
  for select
  using (auth.uid() = user_id);

drop policy if exists "documents_insert_own" on public.documents;
create policy "documents_insert_own"
  on public.documents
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

drop policy if exists "documents_update_own" on public.documents;
create policy "documents_update_own"
  on public.documents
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

drop policy if exists "documents_delete_own" on public.documents;
create policy "documents_delete_own"
  on public.documents
  for delete
  using (auth.uid() = user_id);

-- ============================================================================
-- Row Level Security (RLS) for chapters
-- ============================================================================
alter table public.chapters enable row level security;

drop policy if exists "chapters_select_own" on public.chapters;
create policy "chapters_select_own"
  on public.chapters
  for select
  using (
    auth.uid() = user_id
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.user_id = auth.uid()
    )
  );

drop policy if exists "chapters_insert_own" on public.chapters;
create policy "chapters_insert_own"
  on public.chapters
  for insert
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.user_id = auth.uid()
    )
  );

drop policy if exists "chapters_update_own" on public.chapters;
create policy "chapters_update_own"
  on public.chapters
  for update
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.user_id = auth.uid()
    )
  );

drop policy if exists "chapters_delete_own" on public.chapters;
create policy "chapters_delete_own"
  on public.chapters
  for delete
  using (auth.uid() = user_id);

-- ============================================================================
-- Private Supabase Storage bucket (`winx-documents`) and owner-only policies
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('winx-documents', 'winx-documents', false)
on conflict (id) do update set public = false;

drop policy if exists "winx_documents_select_own" on storage.objects;
create policy "winx_documents_select_own"
  on storage.objects
  for select
  using (
    bucket_id = 'winx-documents'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "winx_documents_insert_own" on storage.objects;
create policy "winx_documents_insert_own"
  on storage.objects
  for insert
  with check (
    bucket_id = 'winx-documents'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "winx_documents_update_own" on storage.objects;
create policy "winx_documents_update_own"
  on storage.objects
  for update
  using (
    bucket_id = 'winx-documents'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "winx_documents_delete_own" on storage.objects;
create policy "winx_documents_delete_own"
  on storage.objects
  for delete
  using (
    bucket_id = 'winx-documents'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
