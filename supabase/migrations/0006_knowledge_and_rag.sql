-- Winx Phase 7: Knowledge Base, pgvector Embeddings, Hybrid Search RPCs & RLS
-- Apply after 0001_initial_schema.sql, 0003_security_policies.sql, 0004_projects.sql,
-- and 0005_documents_and_chapters.sql.

-- Enable pgvector extension (supported natively in Supabase PostgreSQL)
create extension if not exists vector;

-- ============================================================================
-- Track indexing status and content hashes on documents and chapters
-- ============================================================================
alter table public.documents
  add column if not exists indexing_status text not null default 'pending',
  add column if not exists indexing_error text null,
  add column if not exists content_hash text null,
  add column if not exists source_version integer not null default 1,
  add column if not exists indexed_at timestamptz null;

alter table public.documents
  drop constraint if exists documents_indexing_status_check;
alter table public.documents
  add constraint documents_indexing_status_check
  check (indexing_status in ('pending', 'processing', 'completed', 'failed', 'not_required'));

alter table public.chapters
  add column if not exists indexing_status text not null default 'pending',
  add column if not exists indexing_error text null,
  add column if not exists content_hash text null,
  add column if not exists source_version integer not null default 1,
  add column if not exists indexed_at timestamptz null;

alter table public.chapters
  drop constraint if exists chapters_indexing_status_check;
alter table public.chapters
  add constraint chapters_indexing_status_check
  check (indexing_status in ('pending', 'processing', 'completed', 'failed', 'not_required'));

-- ============================================================================
-- Knowledge Chunks table (pgvector 768-dim MRL standard for Gemini & OpenAI)
-- ============================================================================
create table if not exists public.knowledge_chunks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid null references public.projects (id) on delete set null,
  document_id uuid null references public.documents (id) on delete cascade,
  chapter_id uuid null references public.chapters (id) on delete cascade,
  source_type text not null,
  chunk_index integer not null,
  content text not null,
  token_count integer not null default 0,
  embedding vector(768) not null,
  embedding_provider text not null,
  embedding_model text not null,
  embedding_dimensions integer not null default 768,
  content_hash text not null,
  source_version integer not null default 1,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint knowledge_chunks_source_type_check check (source_type in ('document', 'chapter')),
  constraint knowledge_chunks_exactly_one_source check (
    (source_type = 'document' and document_id is not null and chapter_id is null)
    or (source_type = 'chapter' and chapter_id is not null and document_id is null)
  ),
  constraint knowledge_chunks_index_nonneg check (chunk_index >= 0),
  constraint knowledge_chunks_dims_positive check (embedding_dimensions > 0)
);

create index if not exists idx_knowledge_chunks_user_project
  on public.knowledge_chunks (user_id, project_id, embedding_model);

create index if not exists idx_knowledge_chunks_document
  on public.knowledge_chunks (document_id, chunk_index asc)
  where document_id is not null;

create index if not exists idx_knowledge_chunks_chapter
  on public.knowledge_chunks (chapter_id, chunk_index asc)
  where chapter_id is not null;

-- HNSW cosine index for fast approximate nearest-neighbor search without training step
create index if not exists idx_knowledge_chunks_embedding_hnsw
  on public.knowledge_chunks using hnsw (embedding vector_cosine_ops);

-- Full-text GIN index for PostgreSQL-native keyword retrieval
create index if not exists idx_knowledge_chunks_content_fts
  on public.knowledge_chunks using gin (to_tsvector('english', content));

drop trigger if exists trg_knowledge_chunks_set_updated_at on public.knowledge_chunks;
create trigger trg_knowledge_chunks_set_updated_at
  before update on public.knowledge_chunks
  for each row
  execute function public.set_updated_at();

-- ============================================================================
-- Row Level Security (RLS) for knowledge_chunks
-- ============================================================================
alter table public.knowledge_chunks enable row level security;

drop policy if exists "knowledge_chunks_select_own" on public.knowledge_chunks;
create policy "knowledge_chunks_select_own"
  on public.knowledge_chunks
  for select
  using (auth.uid() = user_id);

drop policy if exists "knowledge_chunks_insert_own" on public.knowledge_chunks;
create policy "knowledge_chunks_insert_own"
  on public.knowledge_chunks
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

drop policy if exists "knowledge_chunks_update_own" on public.knowledge_chunks;
create policy "knowledge_chunks_update_own"
  on public.knowledge_chunks
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "knowledge_chunks_delete_own" on public.knowledge_chunks;
create policy "knowledge_chunks_delete_own"
  on public.knowledge_chunks
  for delete
  using (auth.uid() = user_id);

-- ============================================================================
-- Strict Owner & Project-Isolated Semantic Vector Search RPC
--   - p_project_id IS NULL  -> searches ONLY unassigned global library chunks
--   - p_project_id NOT NULL -> searches ONLY chunks belonging to that project
--   - Enforces embedding_model and embedding_dimensions compatibility
-- ============================================================================
create or replace function public.match_knowledge_chunks(
  p_user_id uuid,
  p_project_id uuid,
  p_query_embedding vector(768),
  p_embedding_model text,
  p_embedding_dimensions integer,
  p_match_count integer default 12,
  p_min_similarity double precision default 0.30
)
returns table (
  id uuid,
  user_id uuid,
  project_id uuid,
  document_id uuid,
  chapter_id uuid,
  source_type text,
  chunk_index integer,
  content text,
  token_count integer,
  embedding_model text,
  embedding_dimensions integer,
  source_version integer,
  metadata jsonb,
  similarity double precision
)
language sql
stable
as $$
  select
    kc.id,
    kc.user_id,
    kc.project_id,
    kc.document_id,
    kc.chapter_id,
    kc.source_type,
    kc.chunk_index,
    kc.content,
    kc.token_count,
    kc.embedding_model,
    kc.embedding_dimensions,
    kc.source_version,
    kc.metadata,
    1 - (kc.embedding <=> p_query_embedding) as similarity
  from public.knowledge_chunks kc
  where kc.user_id = p_user_id
    and kc.embedding_model = p_embedding_model
    and kc.embedding_dimensions = p_embedding_dimensions
    and (
      (p_project_id is null and kc.project_id is null)
      or (p_project_id is not null and kc.project_id = p_project_id)
    )
    and (1 - (kc.embedding <=> p_query_embedding)) >= p_min_similarity
  order by kc.embedding <=> p_query_embedding asc
  limit greatest(1, least(p_match_count, 50));
$$;

-- ============================================================================
-- Strict Owner & Project-Isolated PostgreSQL Full-Text Keyword Search RPC
-- ============================================================================
create or replace function public.search_knowledge_chunks_keyword(
  p_user_id uuid,
  p_project_id uuid,
  p_query text,
  p_match_count integer default 12
)
returns table (
  id uuid,
  user_id uuid,
  project_id uuid,
  document_id uuid,
  chapter_id uuid,
  source_type text,
  chunk_index integer,
  content text,
  token_count integer,
  embedding_model text,
  embedding_dimensions integer,
  source_version integer,
  metadata jsonb,
  rank double precision
)
language sql
stable
as $$
  with q as (
    select websearch_to_tsquery('english', p_query) as tsq
  )
  select
    kc.id,
    kc.user_id,
    kc.project_id,
    kc.document_id,
    kc.chapter_id,
    kc.source_type,
    kc.chunk_index,
    kc.content,
    kc.token_count,
    kc.embedding_model,
    kc.embedding_dimensions,
    kc.source_version,
    kc.metadata,
    ts_rank_cd(to_tsvector('english', kc.content), q.tsq)::double precision as rank
  from public.knowledge_chunks kc, q
  where kc.user_id = p_user_id
    and (
      (p_project_id is null and kc.project_id is null)
      or (p_project_id is not null and kc.project_id = p_project_id)
    )
    and to_tsvector('english', kc.content) @@ q.tsq
  order by rank desc, kc.chunk_index asc
  limit greatest(1, least(p_match_count, 50));
$$;
