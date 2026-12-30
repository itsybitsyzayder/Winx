# Winx — Production Deployment, Security, and Backup Guide

This guide covers deploying Winx to the cloud (Supabase + Render + Vercel + GitHub) so it runs privately and reliably even when your personal computer is turned off.

---

## 1. Supabase Production Setup

1. **Create a Supabase project** in a region close to your Render backend.
2. **Disable public sign-ups & create the single owner account:**
   - Go to **Authentication → Sign In / Providers → Email**.
   - Disable **Allow new users to sign up**.
   - Go to **Authentication → Users → Add user → Create new user** with your email + strong password and check **Auto Confirm User**.
   - Copy the owner's **User UID** (UUID) for `OWNER_USER_ID` in Render.
3. **Apply SQL migrations in exact order** via Supabase **SQL Editor** (do NOT skip earlier migrations or run destructive drops):
   1. `supabase/migrations/0001_initial_schema.sql`
   2. `supabase/migrations/0003_security_policies.sql`
   3. `supabase/migrations/0004_projects.sql`
   4. `supabase/migrations/0005_documents_and_chapters.sql`
   5. `supabase/migrations/0006_knowledge_and_rag.sql`
   6. `supabase/migrations/0007_persistent_memory.sql`
   7. `supabase/migrations/0008_personalization_and_instructions.sql`
   8. `supabase/migrations/0009_story_intelligence.sql`
   9. `supabase/migrations/0010_advanced_writing_and_chat.sql`
4. **Verify Storage & Extensions:**
   - Confirm `vector` (`pgvector`) extension is enabled under **Database → Extensions**.
   - Confirm the `winx-documents` bucket exists under **Storage** and is marked **Private** (`public = false`).
5. **Configure Auth URLs** (after Vercel URL is live):
   - Go to **Authentication → URL Configuration**.
   - Set **Site URL** to `https://<your-winx-app>.vercel.app`.
   - Add `https://<your-winx-app>.vercel.app/reset-password` to **Redirect URLs**.

---

## 2. Render Backend Deployment

Winx includes [render.yaml](../render.yaml) in the repository root.

1. In **Render Dashboard → New → Blueprint** (or **New → Web Service**), connect your GitHub repository.
2. Verify settings:
   - **Root Directory:** `backend`
   - **Build Command:** `npm ci`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
3. Configure **Environment Variables** in Render (never commit these to Git):
   - `NODE_ENV` = `production`
   - `FRONTEND_URL` = `https://<your-winx-app>.vercel.app` (supports comma-separated origins if using a custom domain too)
   - `SUPABASE_URL` = `https://<your-ref>.supabase.co`
   - `SUPABASE_ANON_KEY` = `<your-supabase-anon-key>`
   - `SUPABASE_SERVICE_ROLE_KEY` = `<your-supabase-service-role-key>` *(secret — backend only)*
   - `OWNER_USER_ID` = `<your-owner-auth-uuid>`
   - `GEMINI_API_KEY` = `<your-gemini-api-key>` (and/or `OPENAI_API_KEY`)
   - `SUPABASE_STORAGE_BUCKET` = `winx-documents`
   - `EMBEDDING_DIMENSIONS` = `768`
4. Deploy and verify `GET https://<your-backend>.onrender.com/api/health` returns HTTP `200` with `"status": "ok"`.

---

## 3. Vercel Frontend Deployment

Winx includes [frontend/vercel.json](../frontend/vercel.json) with SPA route rewrites (`/(.*) -> /index.html`) and security headers.

1. In **Vercel Dashboard → Add New Project**, import your GitHub repository.
2. Set **Root Directory** to `frontend`.
3. Verify build settings:
   - **Framework Preset:** Vite
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. Configure **Environment Variables** in Vercel (**public browser-safe values only**):
   - `VITE_API_BASE_URL` = `https://<your-backend>.onrender.com/api`
   - `VITE_SUPABASE_URL` = `https://<your-ref>.supabase.co`
   - `VITE_SUPABASE_ANON_KEY` = `<your-supabase-anon-key>`
   - **NEVER** add `SUPABASE_SERVICE_ROLE_KEY`, `OWNER_USER_ID`, `GEMINI_API_KEY`, or `OPENAI_API_KEY` to Vercel!
5. Deploy, then copy the live Vercel URL back into Render's `FRONTEND_URL` and Supabase's **Auth → URL Configuration**.

---

## 4. GitHub Workflow & Rollbacks

- Keep `main` protected and always run `npm test --prefix backend` and `npm run build --prefix frontend` before pushing.
- Never commit `.env` files (`.gitignore` excludes `.env` and `.env.*` while tracking `.env.example`).
- **If a secret is ever accidentally committed:** immediately rotate the compromised key in Supabase / Google AI Studio / OpenAI before cleaning Git history.
- **Rolling back:** Both Vercel (Deployments → Promote to Production) and Render (Deploys → Rollback) support one-click rollbacks to a previous build. Database migrations are additive; take a backup before applying any new SQL migration.

---

## 5. Backup, Recovery, and Data Portability

1. **In-App Workspace JSON Backup (Free, built into Winx):**
   - Go to **Settings → Data & Privacy → Export JSON Backup** (`GET /api/export/workspace`).
   - Downloads a secret-free JSON snapshot of your projects, conversations, messages, documents (metadata + extracted text), chapters, memories, personalization settings, global instructions, and story intelligence.
   - Note: Original binary files (`.docx` / `.pdf`) remain in Supabase Storage (`winx-documents`) and can be downloaded individually from **Library**.
2. **Individual Markdown / Plain-Text Exports:**
   - Export any conversation (`.md`/`.txt`), chapter (`.md`/`.txt`), or document (`.md`/`.txt`) directly from the UI.
3. **Supabase Database Backups:**
   - **Free Tier:** Supabase does **not** include automated daily backups or Point-in-Time Recovery (PITR) on the Free plan; projects on the Free tier may also pause after 7 days of inactivity. Use `pg_dump` via Supabase's connection string or Winx's **Export JSON Backup** regularly.
   - **Pro Plan (Paid):** Includes automated daily backups and optional PITR add-on for full point-in-time restoration.
4. **Before running any future migration:** Always export a fresh JSON backup from Settings (and run `pg_dump` if on Free tier).

---

## 6. Estimated Ongoing Service Costs & Platform Notes

Pricing and free-tier terms are subject to change by each vendor and are **not guaranteed permanent**:

| Service | Free Tier Notes | Paid Tier Notes (Typical) |
| --- | --- | --- |
| **Vercel (Frontend)** | Hobby plan available for personal non-commercial projects. | Pro plan if commercial/team limits are needed. |
| **Render (Backend)** | Free Web Service spins down after ~15 min of inactivity (causing ~30–60s cold starts on first request). | Starter always-on instance (~$7/month) avoids cold starts. |
| **Supabase (DB + Auth + Storage)** | Free plan (500 MB DB, 1 GB Storage; pauses after 7 days of inactivity; no automated daily backups). | Pro plan (~$25/month) adds always-on DB, daily backups, and higher limits. |
| **AI Providers (Gemini / OpenAI)** | Google Gemini offers a rate-limited free tier for select models; OpenAI is pay-as-you-go. | Usage-based per million input/output tokens; monitor usage in provider consoles. |
