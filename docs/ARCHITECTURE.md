# Winx — System Architecture

This document describes the current Phase 0 architecture of Winx alongside the planned target architecture from the [Winx Project Blueprint](Winx_Project_Blueprint.md). Implemented components and planned components are explicitly separated.

---

## 1. Architecture Overview

Winx uses a decoupled monorepo architecture with three primary layers:

```text
[ Browser / React + Vite Frontend (port 5173) ]
                     |
                     | HTTP / JSON (CORS restricted to FRONTEND_URL)
                     v
[ Node.js + Express Backend API (port 5000) ]
                     |
                     | Service-role client (backend only)
                     v
[ Supabase (PostgreSQL, Auth, Storage, pgvector — planned Phase 2+) ]
                     |
                     v
[ Cloud AI Provider APIs — planned Phase 3+ ]
```

**Implemented in Phase 0:**
- Monorepo layout (`frontend/`, `backend/`, `supabase/`, `docs/`).
- React + Vite frontend with Bootstrap, custom CSS, React Router, and a temporary Phase 0 status page.
- Express backend with CORS, JSON parsing, `GET /api/health`, centralized error handling, and `dotenv` configuration.
- Centralized backend Supabase client (`backend/src/config/supabase.js`) ready to connect once credentials are supplied.

**Planned for later phases:**
- ChatGPT-inspired UI shell and workspace screens.
- Private owner authentication (Supabase Auth + backend JWT verification).
- Multi-provider AI adapter layer with streaming responses.
- Projects, persistent conversations/messages, document storage, hybrid RAG retrieval, and global/project memory.

---

## 2. Frontend Responsibilities

**Implemented (Phase 0):**
- Bootstraps React 19 with `StrictMode` and `BrowserRouter` (`frontend/src/main.jsx`).
- Loads Bootstrap CSS before custom styles (`frontend/src/styles/global.css`) so custom rules cleanly override defaults.
- Defines initial routes in `frontend/src/App.jsx` (`/` → `HomePage`, `*` → `NotFoundPage`).
- Provides a minimal API helper (`frontend/src/services/api.js`) that reads `VITE_API_BASE_URL` and calls `GET /api/health`.
- Displays live frontend, backend, and Supabase configuration status on the temporary `HomePage`.

**Planned (Phase 1+):**
- Responsive desktop/mobile workspace shell (sidebar, chat view, project workspace, library, memory, personalization, settings).
- Streaming response rendering (SSE) and message controls (copy, regenerate, stop, edit).
- Private login flow using public Supabase client credentials.
- Never stores or accesses AI provider keys or Supabase service-role credentials.

---

## 3. Backend Responsibilities

**Implemented (Phase 0):**
- Separates Express application setup (`backend/src/app.js`) from HTTP server startup (`backend/src/server.js`).
- Loads and validates environment variables centrally via `backend/src/config/env.js`.
- Restricts browser access with CORS (`origin: env.frontendUrl`).
- Parses JSON payloads with a `1mb` size limit (`express.json({ limit: '1mb' })`).
- Exposes `GET /api/health` (`backend/src/routes/health.routes.js`) returning service status, timestamp, and whether Supabase credentials are configured.
- Handles unmatched routes via `notFoundHandler` (JSON `404`) and all thrown/forwarded errors via `errorHandler` (`backend/src/middleware/errorHandler.js`), hiding internal details for `5xx` errors when `NODE_ENV=production`.

**Planned (Phase 1+):**
- Request authentication (`authenticate.js`), rate limiting (`rateLimit.js`), and input validation (`validators/`).
- Domain controllers and services for conversations, projects, documents, memory, retrieval, and AI provider orchestration.
- Context budget enforcement and SSE response streaming.

---

## 4. Supabase Responsibilities

**Implemented (Phase 0):**
- Backend client initialization in `backend/src/config/supabase.js` using `@supabase/supabase-js`.
- Manual connectivity verification script (`backend/scripts/check-supabase.js`).
- Placeholder migration files under `supabase/migrations/` and `supabase/seed.sql`.

**Planned (Phase 2+):**
- **PostgreSQL:** Source of truth for profiles, conversations, messages, projects, project instructions, memories, documents, document chunks, summaries, provider metadata, model configs, and user settings.
- **pgvector:** Semantic vector storage and similarity search over `document_chunks`.
- **Supabase Auth:** Private single-user authentication (no public registration).
- **Supabase Storage:** Original uploaded documents, manuscripts, and generated exports.
- **Row Level Security (RLS):** Enforced on all user tables alongside server-side ownership checks.

---

## 5. Frontend-to-Backend Communication

**Implemented (Phase 0):**
- The frontend reads `VITE_API_BASE_URL` (defaulting to `http://localhost:5000/api`) in `frontend/src/services/api.js`.
- Browser requests from `http://localhost:5173` are permitted by the backend CORS policy configured via `FRONTEND_URL`.
- Vite is configured with `strictPort: true` on port `5173` so the frontend origin stays aligned with the backend CORS setting.
- Currently, only `GET /api/health` is active.

**Planned (Phase 1+):**
- Authenticated REST endpoints (`/api/conversations`, `/api/projects`, `/api/documents`, `/api/memories`, `/api/settings`, `/api/models`).
- Streaming chat responses (`POST /api/chat`) over Server-Sent Events (SSE).

---

## 6. Backend-to-Supabase Communication

**Implemented (Phase 0):**
- `backend/src/config/supabase.js` creates a single stateless Supabase client using `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (`persistSession: false`, `autoRefreshToken: false`, `detectSessionInUrl: false`).
- If credentials are not yet present in `backend/.env`, `supabase` evaluates to `null` and `isSupabaseConfigured` is `false`, allowing the server to boot cleanly in Phase 0 while logging a startup warning.
- Features requiring Supabase call `getSupabase()`, which throws a clear configuration error if credentials are missing.
- `npm run check:supabase --prefix backend` performs a lightweight Auth admin request (`listUsers({ page: 1, perPage: 1 })`) to verify credentials without requiring database tables.

**Planned (Phase 2+):**
- Database queries, migrations, vector search RPCs, and file storage operations routed exclusively through backend services after verifying user identity.

---

## 7. Environment Variable and Secret Boundaries

Winx enforces a strict separation between public frontend configuration and private backend secrets:

- **Frontend (`frontend/.env`, `VITE_` prefix):**
  - Bundled into client JavaScript and treated as **public**.
  - Contains only `VITE_API_BASE_URL` and (in Phase 2+) `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
  - Must **never** contain `SUPABASE_SERVICE_ROLE_KEY` or AI provider API keys.
- **Backend (`backend/.env`):**
  - Server-side only; loaded through `backend/src/config/env.js`.
  - Holds `SUPABASE_SERVICE_ROLE_KEY` and (in later phases) cloud AI provider API keys.
- **Version Control (`.gitignore`):**
  - Ignores `.env` and `.env.*` across the entire repository while keeping `.env.example` templates tracked.

---

## 8. Authentication, Authorization, and RLS Security (Implemented in Phase 2)

Winx is a private, single-user application that treats unpublished writing as sensitive data.

### Implemented in Phase 2

- **Frontend Supabase Auth (`frontend/src/services/supabase.js`, `frontend/src/contexts/AuthContext.jsx`):**
  - Uses only public `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
  - Restores existing sessions via `supabase.auth.getSession()` and subscribes to `onAuthStateChange` (handling login, logout, token refresh, and `PASSWORD_RECOVERY`).
  - Provides email/password sign-in (`signInWithPassword`), sign-out (`signOut`), password reset request (`resetPasswordForEmail` redirecting to `/reset-password`), and password update (`updateUser({ password })`).
  - No public registration UI or sign-up endpoint exists.
- **Protected Frontend Routes (`frontend/src/components/auth/ProtectedRoute.jsx`):**
  - Wraps all workspace routes (`/`, `/chat/:conversationId`, `/projects`, `/projects/:projectId`, `/library`, `/memory`, `/personalization`, `/settings`).
  - Blocks rendering protected UI while `loading` is true to prevent flashing private screens, redirects unauthenticated users to `/login` while preserving the original destination, and fails closed if Supabase env vars are missing.
- **Authenticated API Client (`frontend/src/services/api.js`):**
  - `apiFetch` retrieves the active Supabase session access token and attaches `Authorization: Bearer <access_token>` to protected requests (such as `GET /api/auth/me`).
  - Keeps `GET /api/health` public (`requireAuth: false`) and handles `401`/`403` cleanly without logging tokens.
- **Backend JWT Verification & Single-Owner Authorization (`backend/src/middleware/authenticate.js`, `backend/src/routes/auth.routes.js`):**
  - Fails closed with `503` if Supabase or `OWNER_USER_ID` is not configured.
  - Rejects missing or malformed `Authorization: Bearer <token>` headers with `401`.
  - Verifies the token server-side with `supabase.auth.getUser(token)` (never trusting frontend-supplied user IDs, emails, or headers).
  - Compares the verified `user.id` against backend-only `OWNER_USER_ID`, rejecting any non-owner account with `403`.
  - Attaches verified `{ id, email }` to `req.user` and exposes `GET /api/auth/me` to confirm authorization.

### Planned RLS Strategy for Future Database Tables (Phase 3+)

- When domain tables (`conversations`, `messages`, `projects`, `project_instructions`, `documents`, `document_chunks`, `memories`, `user_settings`) are introduced via SQL migrations in `supabase/migrations/`, every table will enable **Row Level Security (RLS)** and scope access to `auth.uid() = user_id` (authenticated identity from Supabase Auth, never trusting client-supplied IDs).
- **Critical service-role rule:** Because the backend's `SUPABASE_SERVICE_ROLE_KEY` bypasses PostgreSQL RLS, every protected backend route **must** continue enforcing `authenticate` (JWT + `OWNER_USER_ID`) before performing any privileged read or write.
- No placeholder RLS policies are created for tables that do not exist yet.

---

## 9. AI Provider Integration and Chat Engine (Implemented in Phase 3)

All AI requests flow exclusively through the authenticated Express backend; the browser never holds provider keys or calls provider endpoints directly.

### Modular Provider Layer (`backend/src/services/ai/`)

- **`modelRegistry.js`:** Centralized catalog of verified models (`openai:gpt-4o`, `openai:gpt-4o-mini`, `gemini:gemini-2.5-flash`, `gemini:gemini-2.5-pro`) with verified context windows, max output tokens, and capabilities. `getAvailableModels()` returns **only** models whose provider API key is configured in `backend/.env`.
- **`providers/openaiAdapter.js`:** Uses the official `openai` Node.js SDK and the Responses API (`client.responses.create` with `stream: true`, `instructions`, `input`, and `AbortSignal`).
- **`providers/geminiAdapter.js`:** Uses the official `@google/genai` SDK (`ai.models.generateContentStream` / `generateContent` with `systemInstruction`, `assistant` → `model` role mapping, and `abortSignal`).
- **`providerFactory.js`:** Resolves the adapter by provider ID. Adding another provider only requires registering its models in `modelRegistry.js` and adding an adapter case here.
- **`errors.js`:** Normalizes provider errors (missing/invalid keys, rate limits/quota `429`, timeouts `504`, network failures `502`, invalid requests `400`, aborts `499`) into safe user-facing messages without exposing secrets or raw stack traces.

### Chat Engine & Context-Budget Safeguards (`backend/src/services/chat/`)

- **`contextBudget.js`:**
  - Enforces message count (`<= 60`), per-message (`<= 60,000` chars), and total payload (`<= 250,000` chars) limits.
  - Accepts only `user` and `assistant` roles from the client (rejecting `system` role injection with `400`).
  - Estimates token usage conservatively against each model's verified `contextWindow`, reserving space for system instructions, output tokens, and a safety margin. Always preserves the latest user message (rejecting oversized single prompts with `400`) and trims oldest history turns cleanly when needed.
- **`chatService.js`:** Applies server-controlled system instructions, resolves the model and adapter, and executes non-streaming or streaming completions.

### Authenticated Endpoints & SSE Event Protocol

- **`GET /api/ai/models`** (`authenticate` required): Returns `{ models, providers, configured, message }`.
- **`POST /api/chat/completions`** (`authenticate` required): Accepts `{ model, messages, generationConfig, stream }`.
  - When `stream: false`: returns JSON `{ model, displayName, provider, message, usage, contextInfo }`.
  - When `stream: true` (default): validates the request before opening SSE (`Content-Type: text/event-stream`), wires `res.on('close')` to an `AbortController` to cancel provider generation on disconnect, and emits structured events:
    - `event: start` — `{ model, displayName, provider, contextInfo }`
    - `event: delta` — `{ text }` (progressive text chunks)
    - `event: done` — `{ model, displayName, provider, usage, finishReason: "stop" }` (emitted at most once)
    - `event: error` — `{ code, message, retryable }` (normalized safe error)

---

## 10. Conversation Management, Persistence, and Planned RAG/Memory

### Implemented in Phase 4 — Conversations & Messages

- **Database Migrations (`supabase/migrations/`):**
  - `0001_initial_schema.sql`: Creates `public.conversations` (`id`, `user_id`, `title`, `title_is_custom`, `created_at`, `updated_at`, `last_message_at`, `archived_at`, `metadata`) and `public.messages` (`id`, `conversation_id` with `ON DELETE CASCADE`, `user_id`, `role`, `content`, `model`, `status` in `completed | failed | interrupted`, `client_message_id`, `created_at`, `updated_at`, `metadata`), plus ownership/activity/ordering/search indexes and a partial unique index on `(conversation_id, client_message_id)` for idempotency.
  - `0003_security_policies.sql`: Enables RLS on both tables with `auth.uid() = user_id` policies for `SELECT`, `INSERT`, `UPDATE`, and `DELETE`, additionally verifying parent conversation ownership for `messages`.
- **Backend Conversation Service & API (`conversationService.js`, `conversations.routes.js`):**
  - All endpoints require Phase 2 `authenticate` middleware (`req.user.id`) and filter every query by `user_id = req.user.id` (mandatory because the backend service-role client bypasses RLS).
  - Endpoints: `POST /api/conversations`, `GET /api/conversations` (paginated, active/archived filter, metadata only), `GET /api/conversations/search` (owner-scoped keyword search across titles and message contents), `GET /api/conversations/:conversationId` (conversation + paginated ordered messages), `PATCH /api/conversations/:conversationId`, `POST /api/conversations/:conversationId/archive`, `POST /api/conversations/:conversationId/unarchive`, and `DELETE /api/conversations/:conversationId`.
- **Streaming Persistence & Title Generation (`chat.routes.js`):**
  - First message automatically creates a persistent conversation with a concise auto-generated title (`<= 72` chars, never overwriting manually renamed `title_is_custom` titles).
  - User messages are persisted idempotently via `clientMessageId` (and skipped on explicit `retry: true`).
  - Completed streams save `status = 'completed'`; disconnected partial streams save `status = 'interrupted'` (never `'completed'`); provider failures save `status = 'failed'`. Only `'completed'` turns are included in subsequent AI context.

### Implemented in Phase 5 — Projects & Isolated Project-Specific Instructions

- **Database Migration (`supabase/migrations/0004_projects.sql`):**
  - Creates `public.projects` (`id`, `user_id`, `name`, `description`, `instructions`, `created_at`, `updated_at`, `archived_at`, `metadata`) with length constraints, indexes, and `set_updated_at` trigger.
  - Extends `public.conversations` with `project_id uuid null references public.projects(id) on delete set null`. Deleting a project preserves all of its conversations by detaching them back to general history (`project_id = null`).
  - Enables owner-only RLS on `public.projects` (`auth.uid() = user_id`) and strengthens `public.conversations` `INSERT`/`UPDATE` policies so `project_id` can only reference a project owned by `auth.uid()` or `NULL`.
- **Backend Project Service & API (`projectService.js`, `projects.routes.js`, `conversations.routes.js`):**
  - Protected by Phase 2 `authenticate` (`req.user.id`): `POST /api/projects`, `GET /api/projects`, `GET /api/projects/:projectId`, `PATCH /api/projects/:projectId`, `POST /api/projects/:projectId/archive`, `POST /api/projects/:projectId/restore`, `DELETE /api/projects/:projectId`, `GET /api/projects/:projectId/conversations`, and `PATCH /api/conversations/:conversationId/project`.
- **Server-Side Instruction Hierarchy & Strict Project Isolation (`chatService.js`, `chat.routes.js`):**
  1. Immutable backend application-level instructions (`SERVER_SYSTEM_INSTRUCTION`).
  2. Delimited user-provided project-specific instructions fetched server-side **only** when the active conversation belongs to a non-archived project owned by `req.user.id`.
  3. Conversation messages (budgeted against the model's verified context window).
  - Project A conversations never see Project B instructions; general conversations never receive project instructions; moving a conversation or editing project instructions updates future responses while leaving prior messages unchanged.

### Implemented in Phase 6 — Documents, Private Storage & Chapters

- **Database & Storage Migration (`supabase/migrations/0005_documents_and_chapters.sql`):**
  - `public.documents`: Stores uploaded file metadata, `storage_path`, `source_type` (`uploaded | created`), `extracted_text`, `word_count`, and `processing_status` (`pending | processing | completed | failed | not_required`). Uses `project_id references public.projects(id) on delete set null` so deleting a project preserves documents in the global library.
  - `public.chapters`: Stores project-scoped long-form chapters (`chapter_number`, `sort_order`, `content`, server-calculated `word_count`, `status` in `draft | revised | final`), indexed on `(project_id, sort_order, chapter_number, created_at)` for large chapter collections. Uses `project_id references public.projects(id) on delete restrict` to prevent accidentally destroying chapters when deleting a project.
  - Private Storage bucket `winx-documents` (`public = false`) with owner-only `storage.objects` policies enforcing `<owner_uuid>/<projectId|library>/<documentId>-<safeFilename>`.
- **Upload, Validation & Extraction (`backend/src/services/documents/`):**
  - `fileValidation.js`: Enforces extension whitelist (`.txt`, `.md`, `.markdown`, `.docx`, `.pdf`), MIME checks, binary magic-byte signatures (`%PDF-`, `PK\x03\x04`, non-binary UTF-8 check), configurable size limit (`15 MB` default), and path-traversal-safe filenames.
  - `textExtractor.js`: Extracts UTF-8 TXT, raw Markdown, DOCX (`mammoth`), and digital-text PDF (`unpdf`). Does not perform OCR on scanned image-only PDFs. Processing is synchronous in Phase 6 (bounded by `MAX_UPLOAD_FILE_SIZE_BYTES`), with an in-flight lock preventing duplicate concurrent reprocessing jobs.
  - `documentService.js` & `chapterService.js`: All operations verify `req.user.id` and project ownership; failed DB inserts automatically remove orphaned Storage objects; original files are served via 60-second signed URLs (`GET /api/documents/:documentId/download`).

### Implemented in Phase 7 — Knowledge Base, Embeddings, and Hybrid RAG

Core principle: **storage capacity is not the same as active model context.** Winx stores entire manuscripts and document libraries in PostgreSQL/Storage, indexes them into chunked embeddings, and retrieves only the top relevant passages for each user prompt.

- **Database & pgvector Migration (`supabase/migrations/0006_knowledge_and_rag.sql`):**
  - Enables `vector` (`pgvector`) extension.
  - Adds `indexing_status` (`not_indexed | pending | indexing | indexed | failed`), `indexing_error`, `content_hash` (SHA-256), `source_version`, and `indexed_at` to `public.documents` and `public.chapters`.
  - Creates `public.knowledge_chunks` with `vector(768)` embeddings, `embedding_provider`, `embedding_model`, `embedding_dimensions`, `content_hash`, `source_version`, `chunk_index`, `token_count`, `metadata`, `ON DELETE CASCADE` on `document_id` and `chapter_id`, an **HNSW** cosine index (`vector_cosine_ops`, `m = 16`, `ef_construction = 64`), a **GIN** English full-text index (`to_tsvector('english', content)`), and owner-only RLS policies (`auth.uid() = user_id`).
  - Creates `match_knowledge_chunks` (cosine similarity filtered by `p_user_id`, `p_project_id`, `p_embedding_model`, `p_embedding_dimensions`, `p_min_similarity`) and `search_knowledge_chunks_keyword` (`websearch_to_tsquery('english', ...)` + `ts_rank_cd` filtered by `p_user_id` and `p_project_id`).
- **Modular Retrieval Pipeline (`backend/src/services/retrieval/`):**
  - `chunkingService.js`: Markdown-heading, paragraph, and sentence-aware chunker with configurable target/max token size (~3.5 chars/token conservative estimate), controlled overlap, and SHA-256 `computeContentHash`.
  - `embeddingService.js`: Generates `768`-dimensional vectors via Google Gemini (`@google/genai` `embedContent`, default `gemini-embedding-001` with `outputDimensionality: 768`) or OpenAI (`openai` `embeddings.create`, default `text-embedding-3-small` with `dimensions: 768`). Validates every returned vector's length and numeric values; fails gracefully with `503` if no provider is configured. Changing `EMBEDDING_MODEL` prevents incompatible vector comparisons (RPC filters by model & dimensions) and requires re-indexing; changing `EMBEDDING_DIMENSIONS` requires a SQL migration on `knowledge_chunks.embedding` plus re-indexing.
  - `indexingService.js`: Handles `indexDocument`, `indexChapter`, `reindexSource`, `getSourceStatus`, `deleteSourceIndex` (removes chunks only, preserving the original document/chapter), and `getKnowledgeStats`. Skips unchanged content via SHA-256 `content_hash` unless `force: true` is passed, and uses an in-memory per-source lock to reject duplicate concurrent indexing jobs (`409`).
  - `hybridSearchService.js`: Executes semantic vector search and PostgreSQL full-text keyword search in parallel, fuses candidates with **Reciprocal Rank Fusion** (`RRF(d) = sum(1 / (60 + rank))`), deduplicates by chunk ID, applies minimum relevance thresholds, and enforces strict post-RPC owner and project scope verification.
  - `contextBuilder.js`: Fits top ranked chunks into a conservative retrieval token budget, wraps them in explicit untrusted-data delimiters (`<<<RETRIEVED_KNOWLEDGE>>>`) instructing the model to treat retrieved text as reference material rather than system commands, and returns clean public source metadata (omitting internal storage paths).
- **Authenticated Knowledge Endpoints (`backend/src/routes/knowledge.routes.js`):**
  - `POST /api/knowledge/documents/:documentId/index`, `POST /api/knowledge/chapters/:chapterId/index`, `POST /api/knowledge/sources/:sourceId/reindex`, `GET /api/knowledge/sources/:sourceId/status`, `DELETE /api/knowledge/sources/:sourceId/index`, `GET /api/knowledge/stats`, and `POST /api/knowledge/search`.
- **Chat RAG Integration & Strict Project Isolation (`chat.routes.js`, `chatService.js`):**
  - Before calling the AI provider, `POST /api/chat/completions` runs scoped hybrid search: Project A conversations query only `project_id = projectA`, Project B conversations query only `project_id = projectB`, and general conversations query only unattached library documents (`project_id IS NULL`).
  - Instruction hierarchy: (1) backend system instruction → (2) project-specific instructions (if in a project) → (3) retrieved knowledge block (if relevant passages found) → (4) budgeted conversation messages.
  - If retrieval fails or no embedding provider is configured, chat falls back cleanly without breaking normal generation.
  - Retrieved `sources` are emitted in SSE `start`/`done` events, persisted in assistant `messages.metadata.sources`, and displayed subtly beneath assistant responses in `MessageBubble.jsx`.

### Implemented in Phase 8 — Persistent Memory Architecture

Kept strictly separate from the Phase 7 Knowledge Base (which stores verbatim documents/chapters and vector chunks): Persistent Memory stores concise, durable facts, preferences, decisions, and continuity notes extracted from conversations or entered manually by the owner.

- **Database Migration (`supabase/migrations/0007_persistent_memory.sql`):**
  - `public.memories`: Stores `scope_type` (`global | project`), `project_id` (`NULL` for global, `ON DELETE CASCADE` for project-scoped memories so deleted projects never leak memories into global scope), `category` (8 structured categories), `memory_type`, `content` (`<= 2000` chars), `confidence`, `evidence_type` (`user_stated | user_confirmed | ai_inference`), `status` (`candidate | approved | rejected | superseded`), `importance` (`1–5`), `source_summary`, `superseded_by`, timestamps, and `metadata`.
  - `public.memory_sources`: Traces each memory back to its real `conversation_id`, `message_id`, `document_id`, `chapter_id`, `source_type`, and `source_excerpt` (never fabricating IDs).
  - `public.memory_history`: Records `created`, `approved`, `edited`, `rejected`, `superseded`, and `restored` transitions. Both `memory_sources` and `memory_history` use `ON DELETE CASCADE` on `memory_id` so permanently deleted memories leave zero lingering private content in retrieval or historical tables.
  - Adds `last_memory_extracted_at` and `last_memory_extracted_message_id` to `public.conversations` to prevent duplicate batch extraction of already-processed turns.
  - Enables owner-only RLS (`auth.uid() = user_id`) and project-ownership validation on all three tables.
- **Modular Memory Services (`backend/src/services/memory/`):**
  - `memoryConstants.js`: Enum validation, category normalization, and credential/secret rejection (`containsSensitiveSecret`).
  - `dedupAndConflictService.js`: Deterministic synonym-normalized paraphrase similarity for duplicate detection and numeric/polarity contradiction detection against existing approved memories in the same scope—never silently merging or overwriting.
  - `memoryService.js`: Owner-verified CRUD, candidate approval (with optional `supersedeMemoryId` to mark an outdated approved memory as `superseded`), rejection, permanent cascade deletion, sources, history, and search.
  - `memoryExtractionService.js`: Batch extraction from completed conversations via the existing Phase 3 AI provider architecture with per-conversation concurrency lock (`409`), strict JSON parsing & schema validation, low-confidence AI speculation filtering, verified `messageId` attribution, and mandatory `status = 'candidate'` staging.
  - `memoryRetrievalService.js` & `memoryContextBuilder.js`: Retrieves **only** `status = 'approved'` memories, ranked by keyword relevance, importance, category baseline, and recency, framed inside `<<<APPROVED_GLOBAL_MEMORIES>>>` and `<<<APPROVED_PROJECT_MEMORIES>>>` untrusted-data blocks within a conservative token budget (`800` tokens default).
- **Authenticated Endpoints (`backend/src/routes/memories.routes.js`):**
  - `GET /api/memories`, `GET /api/memories/candidates`, `POST /api/memories`, `GET /api/memories/:memoryId`, `PATCH /api/memories/:memoryId`, `DELETE /api/memories/:memoryId`, `POST /api/memories/:memoryId/approve`, `POST /api/memories/:memoryId/reject`, `GET /api/memories/:memoryId/sources`, `GET /api/memories/:memoryId/history`, `POST /api/memories/search`, and `POST /api/memories/extract`.
- **Chat Prompt Hierarchy (`chatService.js`, `chat.routes.js`):**
  1. Application-level backend system instructions (`SERVER_SYSTEM_INSTRUCTION`).
  2. Global custom instructions (when enabled and non-empty).
  3. Global personalization settings (concise guidance for configured preferences only).
  4. Applicable project-specific instructions (when in a non-archived project with `instructions_enabled = true`; takes precedence over conflicting global preferences).
  5. Relevant approved global memories.
  6. Relevant approved project memories (strictly for the active project; never Project B; never in general chats).
  7. Relevant Phase 7 knowledge base passages.
  8. Budgeted recent conversation messages (explicit instructions in the current user message take precedence for that turn).
  - Used memory references are returned in SSE `start`/`done` and persisted in assistant `messages.metadata.memories`.

### Implemented in Phase 9 — Personalization & Custom Instructions

Kept conceptually and structurally separate from Persistent Memory (Phase 8):
- **Database Migration (`supabase/migrations/0008_personalization_and_instructions.sql`):**
  - `public.user_personalization_settings`: One row per owner (`user_id unique`) storing nullable, validated preferences (`preferred_language`, `response_length`, `communication_style`, `response_tone`, `formatting_preference`, `explanation_detail`, `technical_language_preference`) with owner-only RLS.
  - `public.user_custom_instructions`: One row per owner (`user_id unique`) storing `instructions` (`<= 8,000` chars) and `is_enabled` with owner-only RLS.
  - Extends `public.projects` with `instructions_enabled boolean not null default true`, reusing `public.projects.instructions` (`<= 16,000` chars) without duplicating data.
- **Backend Services & Endpoints (`backend/src/services/personalization/`):**
  - `personalizationConstants.js`, `personalizationService.js`, `personalizationContextBuilder.js`.
  - Authenticated routes: `GET/PATCH /api/personalization`, `GET/PUT/PATCH/DELETE /api/instructions`, and `GET/PUT/PATCH/DELETE /api/projects/:projectId/instructions`.
  - Disabled global or project instructions are strictly omitted from prompt construction; unset personalization fields are omitted rather than dumping raw defaults.

### Implemented in Phase 10 — Writing Intelligence & Story Organization

All structured story intelligence data belongs strictly to a single project and owner (`user_id` + `project_id`), supplementing Phase 7 RAG passages and Phase 8 Persistent Memory without replacing them.

- **Database Migration (`supabase/migrations/0009_story_intelligence.sql`):**
  - Creates `story_characters`, `story_character_relationships`, `story_locations` (hierarchical via `parent_location_id`), `story_events` (chronological order decoupled from chapter numbering, supporting `confirmed | approximate | relative | unknown` date precision and `flashback` status), `story_facts`, `story_source_references` (reusable provenance to real documents/chapters/conversations/messages), `story_continuity_issues` (`open | resolved | intentional | dismissed`), and `story_analysis_candidates` (`pending | approved | rejected`).
  - Owner-only RLS (`auth.uid() = user_id`) plus verified project ownership on every table.
- **Backend Services & Endpoints (`backend/src/services/story/`, `story.routes.js`):**
  - `storyConstants.js`: Validators plus nickname/alias (`Daniel Reyes` ↔ `Danny Reyes`) and location abbreviation (`St. Mary's Hospital` ↔ `Saint Mary's Hospital`) duplicate detection (surfaces warnings; never auto-merges).
  - `storyService.js`: Owner- and project-verified CRUD enforcing same-project relationships and non-circular location hierarchies.
  - `storyContinuityService.js`: Evidence-based checks for post-death appearances (respecting flashbacks), same-date location conflicts, and numeric fact contradictions, presented as reviewable observations.
  - `storyExtractionService.js`: AI-assisted extraction using Phase 3 providers, staging all results strictly as `pending` candidates with source excerpts and duplicate warnings until owner approval.
  - `storyRetrievalService.js` & `storyContextBuilder.js`: Approved-only, strictly project-isolated retrieval injected into `chatService.js` as `<<<APPROVED_STORY_INTELLIGENCE>>>` (never run for general conversations, never leaking across projects).

### Implemented in Phase 11 — Advanced Writing & Conversation Features

- **Canonical Content Format & Secure Markdown Rendering:**
  - Plain UTF-8 Markdown is the canonical stored format for conversations, chapters, and documents (never stored as rendered HTML).
  - `MarkdownRenderer.jsx` parses Markdown directly into React JSX nodes without `dangerouslySetInnerHTML` (eliminating XSS/script injection) and validates all link URLs strictly to `http:`, `https:`, and `mailto:`.
  - `markdownShortcuts.js` + `FormattingToolbar.jsx` provide `Ctrl/Cmd + B/I/Shift+X/K` shortcuts and a restrained toolbar in both `ChatComposer` and `ChapterEditor`.
- **ChatGPT-Style Message Editing, Regeneration & Continuation:**
  - `PATCH /api/conversations/:conversationId/messages/:messageId` verifies owner & conversation membership, updates the user message, deletes ONLY subsequent messages in that same conversation, updates `last_message_at`, and restarts AI generation with the edited history.
  - `POST /api/chat/completions` supports `replaceMessageId` (Regenerate replaces the previous AI response cleanly) and `continueMessageId` (Continue appends seamlessly to the existing response without restarting).
- **Database Migration (`supabase/migrations/0010_advanced_writing_and_chat.sql`):**
  - `public.message_feedback` (owner-only RLS, `unique (user_id, message_id)` preventing duplicates) and `public.content_versions` (owner-only RLS, chapter/document snapshots).
- **Writing Tools, Autosave, Versions & Export (`backend/src/services/writing/`, `writing.routes.js`):**
  - `POST /api/writing/transform` executes 19 selected-text operations using Phase 3 AI providers + verified project/personalization/memory/story context without ever mutating the original text until explicitly accepted.
  - `ChapterEditor.jsx` provides 2.5s debounced serialized autosave, live stats, version snapshots/restore (auto-saving current chapter state before restoring), and `.md`/`.txt` exports (`GET /api/conversations/:id/export`, `GET /api/chapters/:id/export`, `GET /api/documents/:id/export`).

---

## 11. Deployment, Security Hardening, and Backup Architecture (Implemented in Phase 12)

- **Frontend (Vercel — `frontend/vercel.json`):** Static Vite SPA build with route-level `React.lazy` code splitting, SPA fallback rewrites (`/(.*) -> /index.html`), security headers, and strict public-only `VITE_*` variables (no `localhost` fallback in production).
- **Backend (Render — `render.yaml`):** Node.js/Express service binding `0.0.0.0:$PORT` with `/api/health` probes, `trust proxy`, `x-powered-by` disabled, `securityHeadersMiddleware`, strict comma-separated `FRONTEND_URL` CORS allowlist, in-memory sliding-window rate limiters (`240/min` general, `45/min` AI/upload/indexing), sanitized `errorId` logging, and graceful `SIGTERM`/`SIGINT` shutdown.
- **Database, Auth, Storage (Supabase):** 9 ordered SQL migrations (`0001`–`0010`) with owner-only RLS on every user-owned table, private `winx-documents` Storage bucket, and backend independent JWT + `OWNER_USER_ID` enforcement.
- **Data Portability & Backup:** Authenticated `GET /api/export/workspace` downloads a secret-free JSON snapshot of all workspace entities from **Settings**, complementing individual `.md`/`.txt` exports and Supabase database backups. See [docs/DEPLOYMENT.md](DEPLOYMENT.md) for full instructions.
