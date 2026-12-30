# Winx

Winx is a private, single-user AI web application inspired by ChatGPT. It is designed as a personal AI-powered workspace combining familiar chat conversations with project-specific instructions, persistent memory, document storage, and a searchable knowledge base for long-form writing projects.

> **Current Status:** All 12 planned phases (Phases 0–12) are implemented and verified locally: Project Initialization, Editorial UI/UX, Supabase Auth & Private Owner Access, AI Provider Integration (OpenAI + Google Gemini SSE streaming), Persistent Conversations, Persistent Projects, Persistent Documents & Chapters, Knowledge Base & Hybrid RAG (`pgvector`), Persistent Memory, Personalization & Custom Instructions, Writing Intelligence & Story Organization, Advanced Writing & Conversation Features, and Production Deployment, Security & Reliability Hardening. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) to deploy to Supabase, Render, and Vercel.

---

## Main Objectives

Winx is being built to let its owner:

- Chat with supported cloud AI models through a unified interface without being locked into one vendor.
- Persist, organize, and revisit conversation history across sessions.
- Create isolated projects with dedicated instructions, documents, memories, and conversations.
- Store large writing libraries (such as hundreds of novel chapters) in Supabase and retrieve only the relevant passages within each model's active context budget.
- Maintain inspectable, editable global and project-scoped memories.
- Access the workspace privately from desktop and mobile browsers.

---

## Technology Stack

| Layer | Technology | Role |
| --- | --- | --- |
| Frontend | React 19, Vite 8 | Single-page web application and dev/build toolchain |
| Styling | Bootstrap 5 + custom CSS | Responsive layout and custom theme styling |
| Routing | React Router 8 | Client-side navigation |
| Backend | Node.js (ESM) + Express 5 | REST API, middleware, orchestration, and secret isolation |
| Database & Auth (Planned / Scaffolded) | Supabase PostgreSQL, Auth, Storage, `pgvector` | Application data, private sign-in, file storage, and semantic retrieval |
| Dev Tooling | npm, `concurrently`, `dotenv`, Git | Monorepo script orchestration and environment management |

---

## Project Folder Structure

```text
Winx/
├── frontend/                   # React + Vite web application
│   ├── public/                 # Static public assets (favicon.svg)
│   ├── src/
│   │   ├── pages/              # Route pages (HomePage.jsx, NotFoundPage.jsx)
│   │   ├── services/           # Backend API client (api.js)
│   │   ├── styles/             # Global custom CSS (global.css)
│   │   ├── components/         # Reserved UI component folders (Phase 1+)
│   │   ├── features/           # Reserved feature folders (Phase 1+)
│   │   ├── contexts/           # Reserved React contexts (Phase 1+)
│   │   ├── hooks/              # Reserved custom hooks (Phase 1+)
│   │   ├── utils/              # Reserved frontend utilities (Phase 1+)
│   │   ├── App.jsx             # React Router route definitions
│   │   └── main.jsx            # React entry point (Bootstrap + BrowserRouter)
│   ├── .env.example            # Frontend public environment template
│   ├── index.html              # HTML entry point
│   ├── package.json            # Frontend dependencies and scripts
│   └── vite.config.js          # Vite dev server and build configuration
│
├── backend/                    # Node.js + Express API server
│   ├── scripts/
│   │   └── check-supabase.js   # Manual Supabase credential connectivity test
│   ├── src/
│   │   ├── config/
│   │   │   ├── env.js          # Centralized dotenv loader and config validation
│   │   │   └── supabase.js     # Backend-only Supabase service-role client
│   │   ├── middleware/
│   │   │   └── errorHandler.js # 404 handler and central JSON error handler
│   │   ├── routes/
│   │   │   └── health.routes.js # GET /api/health endpoint
│   │   ├── controllers/        # Reserved for Phase 1+
│   │   ├── services/           # Reserved for Phase 1+ (ai, chat, retrieval, etc.)
│   │   ├── validators/         # Reserved for Phase 1+
│   │   ├── utils/              # Reserved for Phase 1+
│   │   ├── app.js              # Express app setup (CORS, JSON parsing, routes)
│   │   └── server.js           # HTTP server bootstrap
│   ├── .env.example            # Backend environment and secret template
│   └── package.json            # Backend dependencies and scripts
│
├── supabase/                   # Reserved database migrations and seed files (Phase 2+)
│   ├── migrations/
│   └── seed.sql
│
├── docs/                       # Architecture, blueprint, and technical docs
│   ├── ARCHITECTURE.md         # Current and planned system architecture
│   └── Winx_Project_Blueprint.md # Full product blueprint and roadmap
│
├── .env.example                # Shared non-secret root reference variables
├── .gitignore                  # Git ignore rules (excludes all real .env files)
├── DEVELOPMENT_PROGRESS.md     # Phase-by-phase implementation and verification log
├── package.json                # Root orchestration scripts (concurrently)
└── README.md                   # Project overview and setup instructions
```

> Note: Several placeholder folders and empty files under `frontend/src/`, `backend/src/`, `supabase/`, and `docs/` are reserved for future phases and intentionally left unimplemented in Phase 0.

---

## Prerequisites

- **Node.js** `>= 20` (tested on Node `v26.5.0`)
- **npm** (included with Node.js; tested on `v11.17.0`)
- **Git**
- A **Supabase** project (optional for booting Phase 0 locally; required when verifying `check:supabase` and for Phase 2+ features)

---

## Installation

1. Clone or open the repository:

   ```bash
   git clone <your-repo-url>
   cd Winx
   ```

2. Install root, backend, and frontend dependencies in one command:

   ```bash
   npm run install:all
   ```

   *(Alternatively, run `npm install` in the root, `backend/`, and `frontend/` directories individually.)*

---

## Environment Variables

Real `.env` files are ignored by Git. Copy the provided `.env.example` templates when configuring your local environment:

### Backend (`backend/.env`)

Copy `backend/.env.example` to `backend/.env`:

| Variable | Required in Phase 0? | Description |
| --- | --- | --- |
| `PORT` | Optional (default `5000`) | Port for the Express server |
| `NODE_ENV` | Optional (default `development`) | Runtime mode (`development` or `production`) |
| `FRONTEND_URL` | Optional (default `http://localhost:5173`) | Allowed browser origin for CORS |
| `SUPABASE_URL` | Required | Supabase project URL |
| `SUPABASE_ANON_KEY` | Required | Supabase project anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Required | **SECRET.** Bypasses RLS. Backend only — never expose to the frontend. |
| `OWNER_USER_ID` | Required (Phase 2+) | **Backend only.** Supabase Auth UUID of the manually created owner account. Protected API routes fail closed (`503`) if omitted. |
| `OPENAI_API_KEY` | Optional (Phase 3+) | **Backend only.** OpenAI API key to enable `openai:gpt-4o` and `openai:gpt-4o-mini`. |
| `GEMINI_API_KEY` | Optional (Phase 3+) | **Backend only.** Google Gemini API key to enable `gemini:gemini-2.5-flash` and `gemini:gemini-2.5-pro`. |
| `AI_REQUEST_TIMEOUT_MS` | Optional (default `60000`) | Request timeout in milliseconds for AI provider calls. |
| `SUPABASE_STORAGE_BUCKET` | Optional (default `winx-documents`) | Private Supabase Storage bucket for original uploaded documents. |
| `MAX_UPLOAD_FILE_SIZE_BYTES` | Optional (default `15728640`) | Maximum upload size in bytes (`15 MB` default). |
| `EMBEDDING_PROVIDER` | Optional (auto-detected) | Embedding provider (`gemini` or `openai`). Auto-selects the configured provider if omitted. |
| `EMBEDDING_MODEL` | Optional | Embedding model ID (default `gemini-embedding-001` for Gemini or `text-embedding-3-small` for OpenAI). |
| `EMBEDDING_DIMENSIONS` | Optional (default `768`) | Vector dimensions stored in `public.knowledge_chunks` (`vector(768)`). Changing dimensions requires a migration and full re-index. |

### Frontend (`frontend/.env`)

Copy `frontend/.env.example` to `frontend/.env`:

| Variable | Required? | Description |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Optional (default `http://localhost:5000/api`) | Base URL of the Winx backend API |
| `VITE_SUPABASE_URL` | Required (Phase 2+) | Public Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Required (Phase 2+) | Public Supabase anon key (RLS protects data) |

> **Security rule:** Every `VITE_` variable is bundled into browser JavaScript and is public. Never place `SUPABASE_SERVICE_ROLE_KEY`, `OWNER_USER_ID`, or AI provider API keys in `frontend/.env`.

---

## Supabase Authentication Setup (Single-Owner Private Access)

Winx intentionally has **no public sign-up page or registration endpoint**. Complete these steps in your Supabase dashboard before signing in:

1. **Disable public sign-ups:**
   - Go to **Authentication → Providers → Email** (or **Authentication → Sign In / Providers**).
   - Keep **Email** enabled and disable **Allow new users to sign up** so strangers cannot self-register.
2. **Create the owner account manually:**
   - Go to **Authentication → Users → Add user → Create new user**.
   - Enter your owner email and a strong password, and check **Auto Confirm User**.
3. **Copy the Owner UUID:**
   - In **Authentication → Users**, click your newly created owner user and copy its **User UID** (UUID format).
   - Set `OWNER_USER_ID=<that-uuid>` in `backend/.env` and restart the backend.
4. **Configure Password Recovery URLs:**
   - Go to **Authentication → URL Configuration**.
   - Set **Site URL** to `http://localhost:5173` (and update to your Vercel URL in production).
   - Add `http://localhost:5173/reset-password` to **Redirect URLs**.
   - Note: Real password reset email delivery depends on your Supabase project's email/SMTP configuration (free-tier built-in email has strict rate limits).

---

## Development Commands

Run from the **project root**:

| Command | Description |
| --- | --- |
| `npm run install:all` | Install dependencies for root, backend, and frontend |
| `npm run dev` | Run backend and frontend simultaneously via `concurrently` |
| `npm run dev:backend` | Run only the backend in watch mode (`node --watch`) |
| `npm run dev:frontend` | Run only the frontend Vite dev server |
| `npm run start:backend` | Start the backend without watch mode |
| `npm run build:frontend` | Build the frontend production bundle into `frontend/dist/` |

Run from **`backend/`** (or with `--prefix backend`):

| Command | Description |
| --- | --- |
| `npm test --prefix backend` | Run backend authentication and authorization unit/integration tests |
| `npm run check:supabase --prefix backend` | Verify `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` against Supabase |

---

## Development URLs

- **Frontend (Vite):** `http://localhost:5173`
- **Backend API (Express):** `http://localhost:5000`
- **Backend Health Check:** `http://localhost:5000/api/health`

---

## Current Development Status

- **Phase 0 — Project Initialization and Architecture:** Complete.
- **Phase 1 — UI/UX and Application Layout:** Complete (editorial dark/light workspace UI).
- **Phase 2 — Authentication and Private Access:** Complete (Supabase Auth, protected routes, backend JWT + `OWNER_USER_ID`).
- **Phase 3 — AI Provider Integration and Chat Engine:** Complete (OpenAI + Google Gemini adapters, verified model registry, SSE streaming, Stop/Retry, context-budget safeguards).
- **Phase 4 — Conversation Management and History:** Complete.
  - Supabase SQL migrations (`0001_initial_schema.sql`, `0003_security_policies.sql`) for `public.conversations` and `public.messages` with owner-only RLS and cascading deletes.
  - Authenticated conversation API (`POST/GET/PATCH/DELETE /api/conversations`, `/archive`, `/unarchive`, `/search`) with pagination and strict owner isolation.
  - Persistent streaming chat (`POST /api/chat/completions`) with idempotent `clientMessageId`, automatic titles (preserving custom titles), and `completed` / `interrupted` / `failed` message statuses.
  - Sidebar wired to real conversation history, debounced backend search, rename modal, archive/unarchive, and delete confirmation modal.
- **Phase 5 — Projects and Project-Specific Instructions:** Complete.
  - Supabase migration (`0004_projects.sql`) adding `public.projects`, `conversations.project_id` (`ON DELETE SET NULL` to preserve conversations), and owner-only RLS policies.
  - Authenticated `/api/projects` CRUD, archive/restore, project conversation listing, and `PATCH /api/conversations/:conversationId/project`.
  - Server-side instruction hierarchy applying only the active project's instructions with strict Project A / Project B / General isolation.
  - Persistent `ProjectsPage`, `ProjectWorkspacePage`, and `Sidebar` project navigation + move-to-project controls.
- **Phase 6 — Document and Chapter Management:** Complete.
  - Supabase migration (`0005_documents_and_chapters.sql`) creating `public.documents`, `public.chapters`, owner-only RLS policies, and the private `winx-documents` Storage bucket with owner-scoped storage policies.
  - Strict file validation (`.txt`, `.md`, `.markdown`, `.docx`, `.pdf`), MIME + binary signature checks, filename sanitization, orphan storage cleanup, and synchronous text extraction (`mammoth` for DOCX, `unpdf` for PDF; no OCR for scanned PDFs).
  - Authenticated `/api/documents` (upload, create text, list/filter/search, preview/edit, short-lived signed download URL, reprocess, delete) and `/api/projects/:projectId/chapters` + `/api/chapters` CRUD, reordering, and server-side word counting.
  - Connected `LibraryPage`, `ProjectWorkspacePage` (Documents + Chapters tabs), `UploadDocumentModal`, `DocumentViewerModal`, and `ChapterEditor`.
- **Phase 7 — Knowledge Base, Embeddings, and RAG:** Complete.
  - Supabase migration (`0006_knowledge_and_rag.sql`) enabling `pgvector`, adding indexing metadata columns to `documents` and `chapters`, creating `public.knowledge_chunks` (`vector(768)`, HNSW cosine index, GIN full-text index, owner-only RLS, cascading deletes), and creating owner + project-isolated `match_knowledge_chunks` and `search_knowledge_chunks_keyword` RPCs.
  - Modular retrieval pipeline under `backend/src/services/retrieval/`: paragraph/heading-aware chunking (`chunkingService.js`), Gemini (`gemini-embedding-001`) / OpenAI (`text-embedding-3-small`) embeddings with strict dimension validation (`embeddingService.js`), content-hash-aware indexing with concurrency locks (`indexingService.js`), Reciprocal Rank Fusion hybrid search (`hybridSearchService.js`), and untrusted-data-framed context building (`contextBuilder.js`).
  - Authenticated `/api/knowledge/*` endpoints, best-effort automatic indexing hooks on document/chapter create & content edit, RAG integration in `POST /api/chat/completions` with strict Project A / Project B / General isolation and SSE/persisted source attribution, and frontend indexing status/controls + subtle chat source tags.
- **Phase 8 — Persistent Memory:** Complete.
  - Supabase migration (`0007_persistent_memory.sql`) creating `public.memories`, `public.memory_sources`, and `public.memory_history` with owner-only RLS, project-ownership validation, cascade deletion (purging deleted content from sources and history), and conversation extraction watermarks.
  - Modular memory services under `backend/src/services/memory/`: validation & credential filtering (`memoryConstants.js`), paraphrase deduplication & numeric/polarity conflict detection (`dedupAndConflictService.js`), CRUD + review + history (`memoryService.js`), batch AI candidate extraction (`memoryExtractionService.js`), approved-only scoped retrieval (`memoryRetrievalService.js`), and bounded untrusted-data-framed context assembly (`memoryContextBuilder.js`).
  - Authenticated `/api/memories/*` endpoints, chat engine integration (strict Global vs. Project A vs. Project B isolation, never injecting candidate/rejected/superseded memories), and connected `MemoryPage` (Approved/Candidates/Rejected tabs, conflict superseding, sources & history viewer, conversation extraction) + `ProjectWorkspacePage` Memory tab.
- **Phase 9 — Personalization and Custom Instructions:** Complete.
  - Supabase migration (`0008_personalization_and_instructions.sql`) creating `public.user_personalization_settings`, `public.user_custom_instructions`, and extending `public.projects` with `instructions_enabled` (reusing `projects.instructions` without duplicating data), all with owner-only RLS.
  - Modular personalization services (`backend/src/services/personalization/`), authenticated `/api/personalization`, `/api/instructions`, and `/api/projects/:projectId/instructions` endpoints, and 8-layer prompt hierarchy in `chatService.js` (strictly excluding disabled instructions and isolating project instructions).
  - Connected `PersonalizationPage` (Global Custom Instructions editor with enable/disable + character counter + all 7 personalization preference controls) and upgraded `ProjectWorkspacePage` Instructions tab (enable/disable toggle, active/inactive badge, character count, save/clear).
- **Phase 10 — Writing Intelligence and Story Organization:** Complete.
  - Supabase migration (`0009_story_intelligence.sql`) creating 8 project-isolated tables (`story_characters`, `story_character_relationships`, `story_locations`, `story_events`, `story_facts`, `story_source_references`, `story_continuity_issues`, `story_analysis_candidates`) with owner-only RLS + verified project ownership.
  - Modular services under `backend/src/services/story/` covering CRUD, nickname/alias/abbreviation duplicate detection (never auto-merging), chronological timelines decoupled from chapter numbering, hierarchical locations, evidence-based continuity observations, AI extraction staged strictly as pending review candidates, and bounded project-isolated chat retrieval.
  - Authenticated story intelligence REST endpoints and a dedicated **Story** tab inside `ProjectWorkspacePage` (`StoryWorkspacePanel.jsx`).
- **Phase 11 — Advanced Writing and Conversation Features:** Complete.
  - Supabase migration (`0010_advanced_writing_and_chat.sql`) adding `public.message_feedback` (unique per owner + message) and `public.content_versions` (lightweight chapter/document snapshots) with owner-only RLS.
  - ChatGPT-style earlier message editing (`PATCH /api/conversations/:id/messages/:messageId`) that updates the user message, truncates subsequent messages in that conversation only, and restarts AI generation with the edited history; plus clean **Regenerate** (`replaceMessageId`), **Continue Generating** (`continueMessageId`), **Delete**, and **Feedback** (positive/negative + optional note).
  - Zero-HTML-injection React JSX `MarkdownRenderer` (headings, bold/italic/strikethrough, blockquotes, lists, tables, code blocks with copy, safe `http`/`https`/`mailto` links), keyboard formatting shortcuts (`Ctrl/Cmd + B/I/Shift+X/K`), and compact `FormattingToolbar`.
  - Upgraded `ChapterEditor` with 2.5s debounced serialized autosave, live stats (words, chars, paragraphs, reading time), Markdown preview toggle, 19 selected-text AI writing tools (`POST /api/writing/transform`, non-destructive Accept/Insert/Reject), version history snapshots & safe restore (auto-preserving current state first), and `.md`/`.txt` exports for conversations, chapters, and documents.
- **Phase 12 — Deployment, Security, Reliability, and Final Polish:** Complete.
  - Added cloud deployment configs (`frontend/vercel.json` with SPA rewrites & security headers, `render.yaml` for Render backend).
  - Hardened backend (`security.js` headers & strict CORS allowlist, `rateLimit.js` sliding-window rate limits, safe `errorId` logging in `errorHandler.js`, `0.0.0.0` binding + graceful `SIGTERM`/`SIGINT` shutdown in `server.js`).
  - Added route-level `React.lazy` code splitting in `App.jsx`, removed production `localhost` API fallback, and wired `GET /api/export/workspace` into **Settings → Export JSON Backup**.
  - Authored complete deployment, security, backup/recovery, and cost guide in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

See [DEVELOPMENT_PROGRESS.md](DEVELOPMENT_PROGRESS.md) for detailed verification results and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the system architecture.
