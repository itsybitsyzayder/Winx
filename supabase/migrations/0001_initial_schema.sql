-- Winx Phase 4: Conversations and Messages Schema
-- Apply via Supabase CLI (`supabase db push`) or Supabase Dashboard SQL Editor.

create extension if not exists pgcrypto;

-- Reusable trigger function to keep updated_at current on row updates.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================================
-- Conversations table
-- ============================================================================
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null default 'New conversation',
  title_is_custom boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  archived_at timestamptz null,
  metadata jsonb not null default '{}'::jsonb,

  constraint conversations_title_not_empty check (char_length(btrim(title)) between 1 and 200)
);

create index if not exists idx_conversations_user_activity
  on public.conversations (user_id, last_message_at desc);

create index if not exists idx_conversations_user_archived_activity
  on public.conversations (user_id, archived_at, last_message_at desc);

create index if not exists idx_conversations_title_search
  on public.conversations using gin (to_tsvector('english', title));

drop trigger if exists trg_conversations_set_updated_at on public.conversations;
create trigger trg_conversations_set_updated_at
  before update on public.conversations
  for each row
  execute function public.set_updated_at();

-- ============================================================================
-- Messages table
-- ============================================================================
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null,
  content text not null default '',
  model text null,
  status text not null default 'completed',
  client_message_id text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb,

  constraint messages_role_check check (role in ('user', 'assistant')),
  constraint messages_status_check check (status in ('completed', 'failed', 'interrupted'))
);

create index if not exists idx_messages_conversation_order
  on public.messages (conversation_id, created_at asc, id asc);

create index if not exists idx_messages_user_created
  on public.messages (user_id, created_at desc);

-- Prevents duplicate user message persistence on retries or network glitches.
create unique index if not exists idx_messages_conv_client_msg_id
  on public.messages (conversation_id, client_message_id)
  where client_message_id is not null;

create index if not exists idx_messages_content_search
  on public.messages using gin (to_tsvector('english', content));

drop trigger if exists trg_messages_set_updated_at on public.messages;
create trigger trg_messages_set_updated_at
  before update on public.messages
  for each row
  execute function public.set_updated_at();
