// Builds and configures the Express application (middleware + routes).
// Starting the HTTP server happens in server.js.
import express from 'express';
import cors from 'cors';
import { env } from './config/env.js';
import healthRoutes from './routes/health.routes.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

const app = express();

// Only the Winx frontend may call this API from a browser.
app.use(cors({ origin: env.frontendUrl }));

// Parse JSON request bodies (limit keeps oversized payloads out).
app.use(express.json({ limit: '1mb' }));

// Routes
app.use('/api/health', healthRoutes);

// Must come after all routes.
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
