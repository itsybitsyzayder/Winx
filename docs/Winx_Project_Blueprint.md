# Winx --- Project Blueprint

> A private, single-user AI workspace with ChatGPT-style conversations,
> persistent memory, project-specific instructions, and a searchable
> knowledge base for long-form writing.

**Project name:** Winx\
**Project type:** Personal web application\
**Initial target:** Responsive web application (desktop and mobile
browser)\
**Deployment target:** Vercel + Render + Supabase\
**AI approach:** Cloud AI APIs only\
**Budget target:** Start on free tiers; AI API usage may still cost
money

------------------------------------------------------------------------

## 1. Product vision

Winx is a personal AI assistant that combines a familiar chat experience
with long-term, searchable knowledge.

The application should let its owner:

-   Chat with supported AI models through API providers.
-   Keep conversations and search conversation history.
-   Create projects with their own instructions, memories, files, and
    conversations.
-   Store hundreds of novel chapters and other large documents.
-   Retrieve relevant passages from stored material when asking
    questions.
-   Maintain global and project-specific memories across sessions.
-   Review, edit, approve, or delete saved memories.
-   Change AI provider and model without losing conversations or project
    data.
-   Use the application from desktop and mobile browsers.

### Core product principle

**Storage capacity is not the same as active model context.**

Winx can store hundreds of chapters in Supabase, but it should not send
every chapter to the AI with every message. It should retrieve relevant
passages, summaries, and structured facts for each request, then fit
those results within the selected model's context limit.

Winx does not train or host its own foundation model. It orchestrates
existing cloud AI APIs.

------------------------------------------------------------------------

## 2. MVP scope

Build the following first.

### MVP features

1.  Private sign-in.
2.  Chat interface with streaming responses.
3.  Create, rename, archive, and delete conversations.
4.  Persist messages and conversation history.
5.  Select an AI provider and model.
6.  Global custom instructions.
7.  Create and manage projects.
8.  Project-specific instructions.
9.  Upload, create, edit, and organize documents.
10. Store chapter text and metadata.
11. Split documents into searchable chunks.
12. Retrieve relevant chunks for AI requests.
13. Show which sources were used in an answer.
14. Basic global and project memory management.
15. Responsive desktop and mobile layouts.

### Later features

-   Automatic memory extraction with review controls.
-   Character profiles and relationship tracking.
-   Story timeline and event tracking.
-   Chapter summaries and arc summaries.
-   Continuity checking across chapters.
-   Conversation branching.
-   Document version history.
-   PWA installation.
-   More file formats and richer document editing.
-   Advanced retrieval settings.

Do not build every advanced feature before the core chat, persistence,
and retrieval pipeline is reliable.

------------------------------------------------------------------------

## 3. Recommended technology stack

  Area              Technology               Responsibility
  ----------------- ------------------------ --------------------------------
  Frontend          React + Vite             Web application
  Styling           Bootstrap + custom CSS   Responsive interface
  Routing           React Router             Frontend navigation
  Backend           Node.js + Express        API, orchestration, security
  Database          Supabase PostgreSQL      Application data
  Vector search     Supabase pgvector        Semantic retrieval
  Authentication    Supabase Auth            Private owner sign-in
  File storage      Supabase Storage         Original uploads and exports
  Hosting           Vercel                   Frontend
  Backend hosting   Render                   Express API
  Source control    GitHub                   Version control
  AI providers      Provider APIs            Text generation and embeddings

Use current supported package versions when setting up the project. Do
not copy old version numbers from an outdated tutorial.

### Important hosting notes

-   Keep provider API keys on the backend, never in frontend environment
    variables.
-   Render free services may sleep when inactive, causing a delay on the
    first request.
-   Free-tier limits, inactivity policies, storage quotas, and available
    features can change.
-   A free hosting plan does not guarantee permanent uptime or zero
    operating costs.
-   AI API calls may be billed even when the web hosting is free.
-   Keep backups because a free database plan should not be treated as
    the only copy of important manuscripts.

------------------------------------------------------------------------

## 4. System architecture

``` text
Your browser
    |
    v
Vercel — React frontend
    |
    | HTTPS requests
    v
Render — Node.js / Express backend
    |
    +---- Authentication verification
    |
    +---- Conversation service
    |
    +---- Project and document service
    |
    +---- Memory service
    |
    +---- Retrieval service
    |         |
    |         v
    |     Supabase PostgreSQL + pgvector
    |
    +---- AI provider manager
              |
              +---- Provider A API
              +---- Provider B API
              +---- Provider C API

Supabase Storage
    |
    +---- Uploaded documents
    +---- Generated exports
    +---- Other user files
```

### Responsibilities

**Frontend** - Displays the chat and project interface. - Sends requests
to the backend. - Displays streamed AI responses. - Never contains
provider secrets or privileged database credentials.

**Backend** - Verifies the signed-in user. - Loads instructions,
memories, and project context. - Searches the knowledge base. - Selects
the configured AI provider and model. - Builds the request within the
model's context budget. - Saves messages and relevant metadata. -
Streams the answer to the frontend.

**Supabase** - Stores users' application data. - Stores documents and
document chunks. - Stores embeddings for semantic search. - Enforces
access policies. - Stores uploaded files.

**AI provider** - Generates responses. - May generate embeddings if the
selected provider supports it. - Does not own Winx's source-of-truth
memory or project database.

------------------------------------------------------------------------

## 5. Repository structure

Use a monorepo so the frontend, backend, database migrations, and
documentation stay together.

``` text
winx/
|
|-- frontend/
|   |-- public/
|   |   |-- favicon.svg
|   |
|   |-- src/
|   |   |-- assets/
|   |   |
|   |   |-- components/
|   |   |   |-- common/
|   |   |   |-- layout/
|   |   |   |-- chat/
|   |   |   |-- projects/
|   |   |   |-- documents/
|   |   |   |-- memory/
|   |   |   |-- settings/
|   |   |
|   |   |-- pages/
|   |   |   |-- HomePage.jsx
|   |   |   |-- ChatPage.jsx
|   |   |   |-- ProjectPage.jsx
|   |   |   |-- ProjectWorkspacePage.jsx
|   |   |   |-- MemoryPage.jsx
|   |   |   |-- PersonalizationPage.jsx
|   |   |   |-- LibraryPage.jsx
|   |   |   |-- SettingsPage.jsx
|   |   |   |-- LoginPage.jsx
|   |   |
|   |   |-- features/
|   |   |   |-- chat/
|   |   |   |-- projects/
|   |   |   |-- documents/
|   |   |   |-- memory/
|   |   |   |-- personalization/
|   |   |
|   |   |-- hooks/
|   |   |-- contexts/
|   |   |-- services/
|   |   |-- utils/
|   |   |-- styles/
|   |   |-- App.jsx
|   |   |-- main.jsx
|   |
|   |-- .env.example
|   |-- package.json
|   |-- vite.config.js
|
|-- backend/
|   |-- src/
|   |   |-- config/
|   |   |   |-- env.js
|   |   |   |-- supabase.js
|   |   |
|   |   |-- middleware/
|   |   |   |-- authenticate.js
|   |   |   |-- errorHandler.js
|   |   |   |-- rateLimit.js
|   |   |
|   |   |-- routes/
|   |   |   |-- chat.routes.js
|   |   |   |-- conversations.routes.js
|   |   |   |-- projects.routes.js
|   |   |   |-- documents.routes.js
|   |   |   |-- memories.routes.js
|   |   |   |-- settings.routes.js
|   |   |
|   |   |-- controllers/
|   |   |
|   |   |-- services/
|   |   |   |-- ai/
|   |   |   |   |-- providerManager.js
|   |   |   |   |-- providers/
|   |   |   |   |-- modelRegistry.js
|   |   |   |
|   |   |   |-- chat/
|   |   |   |   |-- chatService.js
|   |   |   |   |-- promptBuilder.js
|   |   |   |   |-- contextBudget.js
|   |   |   |
|   |   |   |-- retrieval/
|   |   |   |   |-- chunkingService.js
|   |   |   |   |-- embeddingService.js
|   |   |   |   |-- searchService.js
|   |   |   |   |-- rerankingService.js
|   |   |   |
|   |   |   |-- memory/
|   |   |   |   |-- memoryService.js
|   |   |   |   |-- memoryExtractionService.js
|   |   |   |
|   |   |   |-- documents/
|   |   |   |-- projects/
|   |   |   |-- conversations/
|   |   |
|   |   |-- validators/
|   |   |-- utils/
|   |   |-- app.js
|   |   |-- server.js
|   |
|   |-- .env.example
|   |-- package.json
|
|-- supabase/
|   |-- migrations/
|   |   |-- 0001_initial_schema.sql
|   |   |-- 0002_vector_search.sql
|   |   |-- 0003_security_policies.sql
|   |
|   |-- seed.sql
|
|-- docs/
|   |-- PRODUCT_SPEC.md
|   |-- ARCHITECTURE.md
|   |-- DATABASE_SCHEMA.md
|   |-- MEMORY_DESIGN.md
|   |-- RETRIEVAL_DESIGN.md
|   |-- API_REFERENCE.md
|   |-- DEPLOYMENT.md
|   |-- DEVELOPMENT_ROADMAP.md
|
|-- .gitignore
|-- .env.example
|-- package.json
|-- README.md
```

Create folders when their feature is being implemented. This is the
target structure, not a requirement to create dozens of empty files on
day one.

------------------------------------------------------------------------

## 6. Application navigation

Suggested sidebar:

``` text
WINX

[ + New chat ]
[ Search ]

RECENTS
  Conversation title
  Conversation title
  Conversation title

PROJECTS
  Novel project
  Research project
  + New project

LIBRARY

PERSONALIZATION
  Memory
  Custom instructions

SETTINGS
  AI providers
  Models
  General
```

### Main screens

**Home** - New chat action. - Recent conversations. - Recent projects. -
Quick access to the library.

**Chat** - Message history. - Model selector. - Message composer. -
Attachment control. - Stop generation. - Regenerate response. - Edit and
resend message. - Copy response. - Source references when retrieval was
used.

**Project workspace** - Project overview. - Project instructions. -
Project memory. - Documents and chapters. - Characters and timeline
(later phase). - Conversations belonging to the project.

**Memory** - Global memory list. - Project memory when opened from a
project. - Search, edit, approve, and delete controls. - Memory source
and last-updated information.

**Personalization** - Global custom instructions. - Response
preferences. - Optional writing preferences. - Memory behavior settings.

------------------------------------------------------------------------

## 7. Memory design

Do not treat every previous message as a permanent memory. Conversation
history and memory are different things.

### Memory scopes

  -----------------------------------------------------------------------
  Scope                               Availability
  ----------------------------------- -----------------------------------
  Global memory                       Available to regular chats, subject
                                      to settings

  Project memory                      Available only inside its project

  Conversation history                Available to the conversation and
                                      retrieved when relevant

  Knowledge base                      Searchable source material, scoped
                                      by project or global library
  -----------------------------------------------------------------------

### Suggested memory fields

Each memory should contain:

-   `id`
-   `scope_type` --- global or project
-   `project_id` --- nullable for global memories
-   `content`
-   `category`
-   `source_conversation_id`
-   `source_message_id`
-   `confidence`
-   `status` --- pending, approved, rejected, or archived
-   `created_at`
-   `updated_at`

### Memory behavior

1.  The AI may identify a potentially useful fact during a conversation.
2.  A memory extraction process proposes a concise memory.
3.  The application checks for duplicates or conflicting memories.
4.  The memory is saved as pending or automatically approved according
    to the user's setting.
5.  The owner can edit, approve, reject, or delete it.
6.  Relevant memories are retrieved for future conversations.

Do not silently turn every AI-generated statement into a fact. Prefer
memories grounded in what the user explicitly said or confirmed.

### Memory precedence

When instructions or memories conflict, use an explicit precedence
policy:

1.  Current user message.
2.  Current conversation's applicable instructions.
3.  Project instructions and project facts for project chats.
4.  Global custom instructions and applicable global memories.
5.  General defaults.

A project must not retrieve another project's private knowledge unless
the owner explicitly enables cross-project sharing.

------------------------------------------------------------------------

## 8. Long-document storage and retrieval

### Document storage

Keep the original document intact. Store searchable chunks separately.

A document record should include:

-   Project ID, if project-scoped.
-   Title.
-   Document type.
-   Chapter number, if applicable.
-   Original text or storage-file reference.
-   Word count.
-   Processing status.
-   Created and updated timestamps.

### Chunking

For an initial implementation:

-   Split documents into chunks based on paragraphs and approximate
    token size.
-   Keep a modest overlap between adjacent chunks.
-   Preserve chapter ID, section order, and source location.
-   Avoid splitting in the middle of a paragraph when possible.
-   Store the original full text independently.

Chunk size should be configurable and tested against the selected
embedding model. There is no single ideal size for every document.

### Retrieval pipeline

1.  Receive the user's question.
2.  Identify the active project and conversation.
3.  Search exact terms and semantic similarity.
4.  Filter results by project and document permissions.
5.  Retrieve relevant chunks and nearby context where useful.
6.  Include relevant chapter summaries and structured facts.
7.  Rank and deduplicate results.
8.  Fit the selected material within the model's context budget.
9.  Send the assembled context to the AI.
10. Display source chapters or documents with the response.

Use hybrid search: keyword search plus vector search. Exact character
names, chapter numbers, and distinctive phrases are important in
fiction.

### Context budget

Never assume every model has the same context window. Store model
capabilities in a model registry and reserve tokens for:

-   System and developer instructions.
-   Global and project instructions.
-   Conversation history.
-   Memories.
-   Retrieved documents.
-   User's current message.
-   AI response.

The context builder should trim or summarize lower-priority material
when the budget is reached.

------------------------------------------------------------------------

## 9. Initial database design

Suggested core tables:

  Table                    Purpose
  ------------------------ ---------------------------------------------------
  `profiles`               Owner profile and application preferences
  `conversations`          Conversation metadata and project association
  `messages`               Individual user and assistant messages
  `projects`               Project metadata
  `project_instructions`   Project-level instructions
  `memories`               Global and project-scoped memories
  `documents`              Chapters and other source documents
  `document_chunks`        Searchable document segments and embeddings
  `document_summaries`     Chapter and higher-level summaries
  `ai_providers`           Provider configuration metadata (not raw secrets)
  `model_configs`          Model names and capability settings
  `user_settings`          Global application preferences

### Relationships

-   A project has many conversations.
-   A project has many documents.
-   A conversation has many messages.
-   A document has many chunks.
-   A project can have many memories.
-   Global memories have no project ID.
-   A memory can reference the conversation or message from which it was
    derived.

Use UUID primary keys and timestamps. Add indexes for foreign keys,
project filters, document lookup, and conversation ordering.

Use Row Level Security (RLS) and server-side authorization even though
Winx is intended for one person. Do not rely on hiding UI elements as a
security boundary.

------------------------------------------------------------------------

## 10. AI provider integration

Create a provider adapter interface so the rest of the application does
not depend on one vendor's request format.

Conceptual interface:

``` js
const provider = {
  id: "provider-id",

  async generateResponse(options) {
    // Return a normalized response or stream.
  },

  async createEmbedding(texts) {
    // Return vectors when supported.
  },

  async listModels() {
    // Return models supported by this adapter.
  }
};
```

The provider manager should handle:

-   Provider selection.
-   Model selection.
-   API key lookup from backend environment variables.
-   Provider-specific request formatting.
-   Streaming normalization.
-   Error handling.
-   Timeout handling.
-   Usage metadata where available.

Do not assume every provider supports the same features. Maintain a
capability registry for streaming, tool calling, vision, embeddings, and
context limits.

### API key security

-   Store keys in Render environment variables or a suitable secret
    manager.
-   Never commit keys to GitHub.
-   Never expose keys through `VITE_` frontend variables.
-   Never send privileged Supabase service-role credentials to the
    browser.
-   Redact secrets from logs and error responses.

------------------------------------------------------------------------

## 11. API route outline

Initial backend routes could look like this:

``` text
POST   /api/chat
GET    /api/conversations
POST   /api/conversations
GET    /api/conversations/:id
PATCH  /api/conversations/:id
DELETE /api/conversations/:id

GET    /api/projects
POST   /api/projects
GET    /api/projects/:id
PATCH  /api/projects/:id
DELETE /api/projects/:id

GET    /api/projects/:id/documents
POST   /api/projects/:id/documents
GET    /api/documents/:id
PATCH  /api/documents/:id
DELETE /api/documents/:id

GET    /api/memories
POST   /api/memories
PATCH  /api/memories/:id
DELETE /api/memories/:id

GET    /api/settings
PATCH  /api/settings
GET    /api/models
```

Validate every request on the backend. Check ownership and project
access before reading or changing records.

For streaming, use Server-Sent Events (SSE) or another consistent
streaming protocol. Make sure the hosting platform's request limits and
timeout behavior are compatible with the chosen implementation.

------------------------------------------------------------------------

## 12. Environment variables

Create `.env.example` files with placeholder values only.

### Root `.env.example`

``` env
NODE_ENV=development
FRONTEND_URL=http://localhost:5173
BACKEND_URL=http://localhost:5000
```

### Frontend `.env.example`

``` env
VITE_API_BASE_URL=http://localhost:5000/api
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
```

Only public Supabase project information belongs in the frontend. RLS
must protect all exposed data.

### Backend `.env.example`

``` env
PORT=5000
NODE_ENV=development
FRONTEND_URL=http://localhost:5173

SUPABASE_URL=
SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=

OPENAI_API_KEY=
GEMINI_API_KEY=
GROQ_API_KEY=
OPENROUTER_API_KEY=

DEFAULT_AI_PROVIDER=
DEFAULT_AI_MODEL=
DEFAULT_EMBEDDING_PROVIDER=
DEFAULT_EMBEDDING_MODEL=
```

Only configure keys for providers actually implemented. Do not add real
values to this file.

------------------------------------------------------------------------

## 13. Privacy and security

Although Winx is single-user, treat unpublished writing as private data.

Required safeguards:

-   Private authentication; no public account registration.
-   Restrict access to the intended owner.
-   Verify authentication on every protected backend route.
-   Enable and test Supabase RLS policies.
-   Keep provider keys and service-role keys on the backend.
-   Validate uploaded file types and sizes.
-   Use safe file names and storage paths.
-   Avoid logging manuscript contents or secrets unnecessarily.
-   Provide data export and deletion.
-   Back up important documents and database data.
-   Use HTTPS in production.
-   Keep dependencies updated.

Do not rely on an obscure website URL or a hidden login button as access
control.

------------------------------------------------------------------------

## 14. Development roadmap

### Phase 0 --- Foundation

-   Create the GitHub repository.
-   Set up the frontend and backend.
-   Configure local environment variables.
-   Connect Supabase.
-   Establish deployment environments.

**Completion test:** The frontend can call the backend, and the backend
can securely connect to Supabase.

### Phase 1 --- Chat foundation

-   Build the application shell and sidebar.
-   Implement private sign-in.
-   Add provider adapter for the first AI API.
-   Add model selection.
-   Implement streaming chat.
-   Save conversations and messages.

**Completion test:** A conversation survives refresh and can be
reopened.

### Phase 2 --- Projects and instructions

-   Create, edit, archive, and delete projects.
-   Add project-specific instructions.
-   Associate conversations with projects.
-   Enforce project isolation.

**Completion test:** A project conversation receives its own
instructions and does not pull unrelated project data.

### Phase 3 --- Documents and retrieval

-   Add chapter/document management.
-   Add text extraction for the first supported formats.
-   Store original text.
-   Implement chunking and embeddings.
-   Implement hybrid retrieval.
-   Show retrieved sources.

**Completion test:** Ask a question about a particular chapter and
verify that Winx retrieves the correct passage and identifies its
source.

### Phase 4 --- Memory and personalization

-   Add global and project memory.
-   Add memory review and editing.
-   Add automatic memory proposals.
-   Add global custom instructions.
-   Add project memory retrieval.
-   Add memory conflict and duplicate handling.

**Completion test:** A confirmed memory is available in a new relevant
conversation, while project memories remain isolated.

### Phase 5 --- Advanced writing workspace

-   Add chapter summaries.
-   Add character profiles.
-   Add story events and timeline.
-   Add continuity-checking workflows.
-   Add version history and export.

### Phase 6 --- Polish and mobile

-   Improve responsive behavior.
-   Add PWA support if useful.
-   Improve accessibility.
-   Add error states and loading states.
-   Test backups and restore procedures.

------------------------------------------------------------------------

## 15. Definition of done for the first usable release

Winx's first usable release is ready when:

-   The owner can sign in privately.
-   The owner can start and resume conversations.
-   Messages persist in the database.
-   At least one cloud AI provider works.
-   The owner can create projects.
-   Projects have separate instructions.
-   The owner can save and retrieve chapters.
-   The system can search chapter content.
-   Responses can use retrieved chapter passages.
-   The application shows the sources used.
-   Global and project memories can be reviewed and edited.
-   Provider secrets are not exposed in the browser.
-   The app works on desktop and mobile browser.

------------------------------------------------------------------------

## 16. Non-goals for the first release

To keep the project achievable, do not initially build:

-   Multi-user collaboration.
-   Public registration.
-   Subscription or billing systems.
-   A custom-trained foundation model.
-   Self-hosted GPU inference.
-   A native Android or iOS app.
-   Complex autonomous agents.
-   Automatic rewriting of source chapters without confirmation.

These can be reconsidered after the core application is stable.

------------------------------------------------------------------------

## 17. Working rules for development

1.  Build and test one phase at a time.
2.  Keep frontend, backend, and database responsibilities separate.
3.  Never put API keys in frontend code.
4.  Use database migrations for schema changes.
5.  Keep the original document text as the source of truth.
6.  Make memory changes inspectable and reversible where possible.
7.  Keep project knowledge isolated by default.
8.  Test retrieval with known questions and expected source passages.
9.  Record provider usage and handle rate limits gracefully.
10. Do not assume a free-tier service will remain free or keep data
    forever.
11. Back up important writing independently of the application.
12. Document setup and deployment steps as they are implemented.

------------------------------------------------------------------------

## 18. First development milestone

Start with only:

1.  A React/Vite frontend.
2.  An Express backend.
3.  A Supabase project.
4.  Private authentication.
5.  One AI provider adapter.
6.  A basic chat page.
7.  Conversation and message persistence.

Do not begin with the full memory engine or 600-chapter retrieval
system. First prove that the basic application can securely send a
message to an AI API, stream the answer, and save the conversation. Then
build the project and retrieval layers on top of that stable foundation.

**Winx's long-term goal:** A personal AI workspace that can retain a
large library of knowledge, retrieve the right information when needed,
and maintain useful continuity across conversations and projects without
requiring every document to fit inside a single model context window.
