-- Winx Phase 11: Advanced Writing & Conversation Features
-- Adds AI response feedback and lightweight chapter/document version history.
-- Apply after 0001_initial_schema.sql through 0009_story_intelligence.sql.

-- ============================================================================
-- 1. AI Response Feedback table (one feedback record per owner + message)
-- ============================================================================
create table if not exists public.message_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  message_id uuid not null references public.messages (id) on delete cascade,
  rating text not null,
  reason text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint message_feedback_rating_check check (rating in ('positive', 'negative')),
  constraint message_feedback_reason_len check (char_length(reason) <= 1000),
  constraint message_feedback_unique_user_msg unique (user_id, message_id)
);

create index if not exists idx_message_feedback_conv
  on public.message_feedback (user_id, conversation_id, updated_at desc);

drop trigger if exists trg_message_feedback_updated_at on public.message_feedback;
create trigger trg_message_feedback_updated_at
  before update on public.message_feedback
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 2. Lightweight Content Version History table (for chapters & documents)
-- ============================================================================
create table if not exists public.content_versions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  entity_type text not null,
  entity_id uuid not null,
  title text not null default '',
  content text not null default '',
  word_count integer not null default 0,
  version_note text not null default '',
  created_at timestamptz not null default now(),

  constraint content_versions_entity_type_check check (entity_type in ('chapter', 'document')),
  constraint content_versions_word_count_nonneg check (word_count >= 0),
  constraint content_versions_note_len check (char_length(version_note) <= 240)
);

create index if not exists idx_content_versions_lookup
  on public.content_versions (user_id, entity_type, entity_id, created_at desc);

-- ============================================================================
-- 3. Row Level Security (RLS) — strictly owner-only
-- ============================================================================
alter table public.message_feedback enable row level security;
alter table public.content_versions enable row level security;

drop policy if exists "message_feedback_select_own" on public.message_feedback;
create policy "message_feedback_select_own"
  on public.message_feedback for select using (auth.uid() = user_id);

drop policy if exists "message_feedback_insert_own" on public.message_feedback;
create policy "message_feedback_insert_own"
  on public.message_feedback for insert with check (auth.uid() = user_id);

drop policy if exists "message_feedback_update_own" on public.message_feedback;
create policy "message_feedback_update_own"
  on public.message_feedback for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "message_feedback_delete_own" on public.message_feedback;
create policy "message_feedback_delete_own"
  on public.message_feedback for delete using (auth.uid() = user_id);

drop policy if exists "content_versions_select_own" on public.content_versions;
create policy "content_versions_select_own"
  on public.content_versions for select using (auth.uid() = user_id);

drop policy if exists "content_versions_insert_own" on public.content_versions;
create policy "content_versions_insert_own"
  on public.content_versions for insert with check (auth.uid() = user_id);

drop policy if exists "content_versions_delete_own" on public.content_versions;
create policy "content_versions_delete_own"
  on public.content_versions for delete using (auth.uid() = user_id);
