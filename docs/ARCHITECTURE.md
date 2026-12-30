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

## 8. Authentication and Authorization Plans (Planned — Phase 2)

Winx is a private, single-user application, but unpublished writing is treated as sensitive data:

- Private authentication via Supabase Auth with public sign-up disabled.
- Every protected backend route will verify the caller's session/JWT via `backend/src/middleware/authenticate.js` and enforce owner access.
- Supabase Row Level Security (RLS) policies (`supabase/migrations/0003_security_policies.sql`) will backstop database access.
- UI visibility will never be relied upon as a security boundary.

---

## 9. Planned AI Provider Integration (Planned — Later Phase)

Winx will orchestrate cloud AI APIs through a vendor-agnostic adapter interface under `backend/src/services/ai/`:

- `providerManager.js`: Selects provider/model, loads keys from backend environment variables, normalizes streaming, handles timeouts/errors, and records usage metadata.
- `providers/`: Individual vendor adapters implementing normalized `generateResponse`, `createEmbedding`, and `listModels` methods.
- `modelRegistry.js`: Tracks per-model capabilities (context window size, streaming, vision, embeddings, tool calling) so the context builder never overflows a model's limit.

---

## 10. Planned Document Storage, Memory, and RAG Architecture (Planned — Later Phases)

Core principle: **storage capacity is not the same as active model context.**

- **Documents:** Original text is preserved intact (with metadata such as project ID, document type, chapter number, word count, and processing status).
- **Chunking & Embeddings:** Documents are split along paragraph boundaries with modest overlap into `document_chunks` and embedded for semantic search.
- **Hybrid Retrieval:** Combines exact keyword search (crucial for character names, chapter numbers, and exact phrases) with `pgvector` semantic similarity, filtered strictly by project permissions, ranked, deduplicated, and fitted into the selected model's context budget. Responses will cite the retrieved source documents/chapters.
- **Memory:** Distinct from raw conversation history. Supports `global` and `project` scopes with reviewable statuses (`pending`, `approved`, `rejected`, `archived`) and explicit precedence: current message → conversation instructions → project instructions/facts → global instructions/memories → defaults. Projects remain isolated by default.

---

## 11. Planned Deployment Architecture (Planned — Later Phase)

As outlined in the blueprint:

- **Frontend:** Deployed on **Vercel** (static React/Vite build with public `VITE_*` variables).
- **Backend:** Deployed on **Render** (Node.js/Express service with private environment variables for Supabase and AI providers).
- **Database, Auth, Storage:** Hosted on **Supabase** (PostgreSQL + `pgvector` + Auth + Storage).
- **Source Control:** GitHub monorepo with SQL migrations tracked in `supabase/migrations/`.
