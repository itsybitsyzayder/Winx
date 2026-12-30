// Loads environment variables from backend/.env and exposes them as one
// config object. Import `env` from here instead of reading process.env
// directly elsewhere in the code.
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const envFilePath = fileURLToPath(new URL('../../.env', import.meta.url));
dotenv.config({ path: envFilePath, quiet: true });

const port = Number.parseInt(process.env.PORT ?? '5000', 10);
if (Number.isNaN(port)) {
  throw new Error(`Invalid PORT value: "${process.env.PORT}"`);
}

const aiRequestTimeoutMs = Number.parseInt(process.env.AI_REQUEST_TIMEOUT_MS ?? '60000', 10);
if (Number.isNaN(aiRequestTimeoutMs) || aiRequestTimeoutMs <= 0) {
  throw new Error(`Invalid AI_REQUEST_TIMEOUT_MS value: "${process.env.AI_REQUEST_TIMEOUT_MS}"`);
}

const maxUploadFileSizeBytes = Number.parseInt(
  process.env.MAX_UPLOAD_FILE_SIZE_BYTES ?? String(15 * 1024 * 1024),
  10,
);
if (Number.isNaN(maxUploadFileSizeBytes) || maxUploadFileSizeBytes <= 0) {
  throw new Error(
    `Invalid MAX_UPLOAD_FILE_SIZE_BYTES value: "${process.env.MAX_UPLOAD_FILE_SIZE_BYTES}"`,
  );
}

const embeddingDimensions = Number.parseInt(process.env.EMBEDDING_DIMENSIONS ?? '768', 10);
if (Number.isNaN(embeddingDimensions) || embeddingDimensions <= 0) {
  throw new Error(`Invalid EMBEDDING_DIMENSIONS value: "${process.env.EMBEDDING_DIMENSIONS}"`);
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port,
  frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:5173',

  supabaseUrl: process.env.SUPABASE_URL ?? '',
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY ?? '',
  // Secret: bypasses Row Level Security. Backend only, never send to the browser.
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',

  // Backend-only single-owner authorization UUID (Supabase Auth -> Users -> User UID).
  // Protected endpoints fail closed whenever this is empty.
  ownerUserId: (process.env.OWNER_USER_ID ?? '').trim(),

  // AI provider secrets (backend only; never expose to frontend or logs).
  openaiApiKey: (process.env.OPENAI_API_KEY ?? '').trim(),
  geminiApiKey: (process.env.GEMINI_API_KEY ?? '').trim(),
  aiRequestTimeoutMs,

  // Phase 6 private document storage settings.
  supabaseStorageBucket: (process.env.SUPABASE_STORAGE_BUCKET ?? 'winx-documents').trim(),
  maxUploadFileSizeBytes,

  // Phase 7 embedding & RAG settings (backend only).
  embeddingProvider: (process.env.EMBEDDING_PROVIDER ?? '').trim().toLowerCase(),
  embeddingModel: (process.env.EMBEDDING_MODEL ?? '').trim(),
  embeddingDimensions,
};

export const isProduction = env.nodeEnv === 'production';
