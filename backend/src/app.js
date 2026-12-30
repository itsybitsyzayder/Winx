// Builds and configures the Express application (security, middleware, rate limits, routes).
// Starting the HTTP server happens in server.js.
import express from 'express';
import cors from 'cors';
import { isProduction } from './config/env.js';
import { createCorsOptions, securityHeadersMiddleware } from './middleware/security.js';
import { createRateLimiter } from './middleware/rateLimit.js';
import healthRoutes from './routes/health.routes.js';
import authRoutes from './routes/auth.routes.js';
import aiRoutes from './routes/ai.routes.js';
import chatRoutes from './routes/chat.routes.js';
import conversationsRoutes from './routes/conversations.routes.js';
import projectsRoutes from './routes/projects.routes.js';
import documentsRoutes from './routes/documents.routes.js';
import chaptersRoutes from './routes/chapters.routes.js';
import knowledgeRoutes from './routes/knowledge.routes.js';
import memoriesRoutes from './routes/memories.routes.js';
import personalizationRoutes from './routes/personalization.routes.js';
import instructionsRoutes from './routes/instructions.routes.js';
import storyRoutes from './routes/story.routes.js';
import writingRoutes from './routes/writing.routes.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

const app = express();

// Hide Express server fingerprint
app.disable('x-powered-by');

// Trust Render / reverse-proxy headers in production so rate-limit IPs are accurate
if (isProduction) {
  app.set('trust proxy', 1);
}

// Security headers on all responses
app.use(securityHeadersMiddleware);

// Strict CORS allowlist (FRONTEND_URL; supports comma-separated origins)
app.use(cors(createCorsOptions()));

// Parse JSON request bodies (limit keeps oversized payloads out)
app.use(express.json({ limit: '1mb' }));

// Public health check (exempt from auth & rate limits so Render health probes never throttle)
app.use('/api/health', healthRoutes);

// Generous single-user rate limits (in-memory; resets on restart)
const generalLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 240,
  message: 'Too many API requests. Please wait a moment and try again.',
});
const expensiveOpLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 45,
  message: 'Rate limit reached for AI generation, indexing, or uploads. Please wait briefly.',
});

app.use('/api', generalLimiter);

// Protected routes (JWT + single-owner authorization)
app.use('/api/auth', authRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/chat', expensiveOpLimiter, chatRoutes);
app.use('/api/conversations', conversationsRoutes);
app.use('/api/projects', projectsRoutes);
app.use('/api/documents', expensiveOpLimiter, documentsRoutes);
app.use('/api/chapters', chaptersRoutes);
app.use('/api/knowledge', expensiveOpLimiter, knowledgeRoutes);
app.use('/api/memories', memoriesRoutes);
app.use('/api/personalization', personalizationRoutes);
app.use('/api/instructions', instructionsRoutes);
app.use('/api/writing', expensiveOpLimiter);
app.use('/api', storyRoutes);
app.use('/api', writingRoutes);

// Must come after all routes.
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
