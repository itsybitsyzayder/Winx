import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import cors from 'cors';
import {
  createCorsOptions,
  parseAllowedOrigins,
  securityHeadersMiddleware,
} from '../src/middleware/security.js';
import { createRateLimiter } from '../src/middleware/rateLimit.js';
import { createWritingRoutes } from '../src/routes/writing.routes.js';
import { createAuthenticateMiddleware } from '../src/middleware/authenticate.js';
import { errorHandler, notFoundHandler } from '../src/middleware/errorHandler.js';

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';

async function startServer(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

describe('Phase 12 Security Hardening, Rate Limiting, CORS & Workspace Backup Export', () => {
  it('parses comma-separated CORS origins and rejects unlisted origins', async () => {
    const list = parseAllowedOrigins('https://winx.vercel.app/, http://localhost:5173');
    assert.deepEqual(list, ['https://winx.vercel.app', 'http://localhost:5173']);

    const app = express();
    app.disable('x-powered-by');
    app.use(securityHeadersMiddleware);
    app.use(cors(createCorsOptions({ rawOrigins: 'https://winx.vercel.app' })));
    app.get('/ping', (_req, res) => res.json({ ok: true }));
    app.use(notFoundHandler);
    app.use(errorHandler);

    const { server, baseUrl } = await startServer(app);
    try {
      const allowedRes = await fetch(`${baseUrl}/ping`, {
        headers: { Origin: 'https://winx.vercel.app' },
      });
      assert.equal(allowedRes.status, 200);
      assert.equal(allowedRes.headers.get('access-control-allow-origin'), 'https://winx.vercel.app');
      assert.equal(allowedRes.headers.get('x-powered-by'), null);
      assert.equal(allowedRes.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(allowedRes.headers.get('x-frame-options'), 'DENY');
      assert.equal(allowedRes.headers.get('referrer-policy'), 'no-referrer');

      const blockedRes = await fetch(`${baseUrl}/ping`, {
        headers: { Origin: 'https://evil.example.com' },
      });
      assert.equal(blockedRes.status, 403);
    } finally {
      server.close();
    }
  });

  it('enforces sliding-window rate limits with 429 and Retry-After header', async () => {
    const app = express();
    app.use(
      createRateLimiter({
        windowMs: 60_000,
        maxRequests: 2,
        keyGenerator: () => 'test-client',
      }),
    );
    app.get('/limited', (_req, res) => res.json({ ok: true }));

    const { server, baseUrl } = await startServer(app);
    try {
      assert.equal((await fetch(`${baseUrl}/limited`)).status, 200);
      assert.equal((await fetch(`${baseUrl}/limited`)).status, 200);
      const third = await fetch(`${baseUrl}/limited`);
      assert.equal(third.status, 429);
      assert.ok(Number(third.headers.get('retry-after')) >= 1);
      const body = await third.json();
      assert.equal(body.error.code, 'RATE_LIMIT_EXCEEDED');
    } finally {
      server.close();
    }
  });

  it('protects GET /api/export/workspace and returns secret-free owner backup JSON', async () => {
    const fakeClient = {
      from(table) {
        return {
          select() {
            return {
              async eq(_col, uid) {
                if (uid !== OWNER_ID) return { data: [], error: null };
                if (table === 'projects') {
                  return { data: [{ id: 'p1', name: 'My Novel', instructions: 'Third person' }], error: null };
                }
                if (table === 'documents') {
                  return {
                    data: [{ id: 'd1', title: 'Notes', extracted_text: 'Sample text' }],
                    error: null,
                  };
                }
                return { data: [], error: null };
              },
            };
          },
        };
      },
    };

    const authMiddleware = createAuthenticateMiddleware({
      getOwnerUserId: () => OWNER_ID,
      getClient: () => ({
        auth: {
          async getUser(token) {
            if (token === 'owner-token') return { data: { user: { id: OWNER_ID, email: 'owner@winx.local' } }, error: null };
            if (token === 'other-token') return { data: { user: { id: OTHER_ID, email: 'other@winx.local' } }, error: null };
            return { data: { user: null }, error: new Error('Invalid') };
          },
        },
      }),
    });

    const app = express();
    app.use('/api', createWritingRoutes({ authMiddleware, getClient: () => fakeClient }));
    app.use(notFoundHandler);
    app.use(errorHandler);

    const { server, baseUrl } = await startServer(app);
    try {
      assert.equal((await fetch(`${baseUrl}/api/export/workspace`)).status, 401);
      assert.equal(
        (await fetch(`${baseUrl}/api/export/workspace`, { headers: { Authorization: 'Bearer other-token' } })).status,
        403,
      );

      const res = await fetch(`${baseUrl}/api/export/workspace`, {
        headers: { Authorization: 'Bearer owner-token' },
      });
      assert.equal(res.status, 200);
      assert.match(res.headers.get('content-disposition') || '', /winx-backup-\d{4}-\d{2}-\d{2}\.json/);
      const backup = await res.json();
      assert.equal(backup.format, 'winx-workspace-backup-v1');
      assert.equal(backup.data.projects.length, 1);
      assert.equal(backup.data.documents.length, 1);
      assert.equal(JSON.stringify(backup).includes('storage_path'), false);
    } finally {
      server.close();
    }
  });
});
