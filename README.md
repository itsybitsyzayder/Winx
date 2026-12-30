# Winx

Winx is a private, single-user AI web application inspired by ChatGPT. It is designed as a personal AI-powered workspace combining familiar chat conversations with project-specific instructions, persistent memory, document storage, and a searchable knowledge base for long-form writing projects.

> **Current Status:** Phase 0 (Project Initialization and Architecture) is complete. The frontend, backend, environment templates, Supabase backend client scaffolding, and development scripts are initialized and verified. The ChatGPT-style UI, authentication, AI provider integrations, projects, memory, and retrieval features are planned for upcoming phases.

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
| `SUPABASE_URL` | Required for Supabase connection | Supabase project URL |
| `SUPABASE_ANON_KEY` | Planned (Phase 2+) | Supabase project anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Required for Supabase connection | **SECRET.** Bypasses RLS. Backend only — never expose to the frontend. |

### Frontend (`frontend/.env`)

Copy `frontend/.env.example` to `frontend/.env`:

| Variable | Required in Phase 0? | Description |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Optional (default `http://localhost:5000/api`) | Base URL of the Winx backend API |
| `VITE_SUPABASE_URL` | Planned (Phase 2+) | Public Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Planned (Phase 2+) | Public Supabase anon key (RLS protects data) |

> **Security rule:** Every `VITE_` variable is bundled into browser JavaScript and is public. Never place `SUPABASE_SERVICE_ROLE_KEY` or AI provider API keys in `frontend/.env`.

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
| `npm run check:supabase --prefix backend` | Verify `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` against Supabase |

---

## Development URLs

- **Frontend (Vite):** `http://localhost:5173`
- **Backend API (Express):** `http://localhost:5000`
- **Backend Health Check:** `http://localhost:5000/api/health`

---

## Current Development Status

- **Phase 0 — Project Initialization and Architecture:** Complete (verified).
  - Temporary status page renders at `http://localhost:5173` and checks `GET /api/health`.
  - Backend serves `GET /api/health`, handles unknown routes with JSON `404` responses, and hides internal `500` error details in production.
  - Supabase client is configured on the backend and starts gracefully when credentials are not yet set.
- **Next Phase:** Phase 1 — UI/UX and Application Layout (pending approval).

See [DEVELOPMENT_PROGRESS.md](DEVELOPMENT_PROGRESS.md) for detailed verification results and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the system architecture.
