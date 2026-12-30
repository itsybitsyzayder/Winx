import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createAuthenticateMiddleware } from '../src/middleware/authenticate.js';
import healthRoutes from '../src/routes/health.routes.js';
import { errorHandler, notFoundHandler } from '../src/middleware/errorHandler.js';

const OWNER_UUID = '11111111-1111-4111-8111-111111111111';
const OTHER_UUID = '22222222-2222-4222-8222-222222222222';

function createMockSupabase(handler) {
  return {
    auth: {
      getUser: handler,
    },
  };
}

function buildTestServer({ getClient, getOwnerUserId }) {
  const testApp = express();
  testApp.use(express.json());
  testApp.use('/api/health', healthRoutes);

  const authMiddleware = createAuthenticateMiddleware({ getClient, getOwnerUserId });
  testApp.get('/api/auth/me', authMiddleware, (req, res) => {
    res.json({
      authenticated: true,
      authorized: true,
      user: {
        id: req.user.id,
        email: req.user.email,
      },
    });
  });

  testApp.use(notFoundHandler);
  testApp.use(errorHandler);
  return testApp;
}

async function startServer(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

describe('Phase 2 Backend Authentication & Owner Authorization (mocked Supabase)', () => {
  let server;
  let baseUrl;
  let activeClient;
  let activeOwnerId;

  before(async () => {
    const app = buildTestServer({
      getClient: () => activeClient,
      getOwnerUserId: () => activeOwnerId,
    });
    ({ server, baseUrl } = await startServer(app));
  });

  after(() => {
    server.close();
  });

  it('1. Rejects missing Authorization header with 401', async () => {
    activeOwnerId = OWNER_UUID;
    activeClient = createMockSupabase(async () => ({ data: { user: null }, error: null }));

    const res = await fetch(`${baseUrl}/api/auth/me`);
    const body = await res.json();

    assert.equal(res.status, 401);
    assert.match(body.error.message, /authentication required/i);
  });

  it('2. Rejects malformed Bearer headers with 401', async () => {
    activeOwnerId = OWNER_UUID;
    activeClient = createMockSupabase(async () => ({ data: { user: null }, error: null }));

    for (const headerValue of ['Basic abc123', 'Bearer ', 'Bearer token with spaces']) {
      const res = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: headerValue },
      });
      assert.equal(res.status, 401);
    }
  });

  it('3. Rejects invalid token with 401', async () => {
    activeOwnerId = OWNER_UUID;
    activeClient = createMockSupabase(async () => ({
      data: { user: null },
      error: { message: 'invalid JWT' },
    }));

    const res = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: 'Bearer bad.jwt.token' },
    });
    const body = await res.json();

    assert.equal(res.status, 401);
    assert.match(body.error.message, /invalid or expired/i);
  });

  it('4. Rejects expired or unverifiable token (thrown error) with 401', async () => {
    activeOwnerId = OWNER_UUID;
    activeClient = createMockSupabase(async () => {
      throw new Error('upstream token verification failure');
    });

    const res = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: 'Bearer expired.jwt.token' },
    });
    assert.equal(res.status, 401);
  });

  it('5. Rejects authenticated non-owner UUID with 403', async () => {
    activeOwnerId = OWNER_UUID;
    activeClient = createMockSupabase(async () => ({
      data: { user: { id: OTHER_UUID, email: 'intruder@example.com' } },
      error: null,
    }));

    const res = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: 'Bearer valid.nonowner.token' },
    });
    const body = await res.json();

    assert.equal(res.status, 403);
    assert.match(body.error.message, /not authorized/i);
  });

  it('6. Fails closed with 503 when OWNER_USER_ID is missing', async () => {
    activeOwnerId = '';
    activeClient = createMockSupabase(async () => ({
      data: { user: { id: OWNER_UUID, email: 'owner@example.com' } },
      error: null,
    }));

    const res = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: 'Bearer valid.owner.token' },
    });
    assert.equal(res.status, 503);
  });

  it('7. Fails closed with 503 when Supabase client is not configured', async () => {
    activeOwnerId = OWNER_UUID;
    activeClient = null;

    const res = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: 'Bearer valid.owner.token' },
    });
    assert.equal(res.status, 503);
  });

  it('8 & 9. Allows valid owner and returns verified req.user (ignoring spoofed headers)', async () => {
    activeOwnerId = OWNER_UUID;
    activeClient = createMockSupabase(async (token) => {
      assert.equal(token, 'valid.owner.token');
      return {
        data: { user: { id: OWNER_UUID, email: 'owner@example.com' } },
        error: null,
      };
    });

    const res = await fetch(`${baseUrl}/api/auth/me?userId=${OTHER_UUID}`, {
      headers: {
        Authorization: 'Bearer valid.owner.token',
        'x-user-id': OTHER_UUID,
      },
    });
    const body = await res.json();

    assert.equal(res.status, 200);
    assert.deepEqual(body, {
      authenticated: true,
      authorized: true,
      user: {
        id: OWNER_UUID,
        email: 'owner@example.com',
      },
    });
  });

  it('10. Keeps public GET /api/health accessible without authentication', async () => {
    activeOwnerId = '';
    activeClient = null;

    const res = await fetch(`${baseUrl}/api/health`);
    const body = await res.json();

    assert.equal(res.status, 200);
    assert.equal(body.status, 'ok');
    assert.equal(body.service, 'winx-backend');
  });
});
