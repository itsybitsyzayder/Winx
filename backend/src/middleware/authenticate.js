// Express authentication and single-owner authorization middleware.
//
// Security guarantees:
// - Fails closed (503) when Supabase or OWNER_USER_ID is not configured.
// - Requires a valid "Authorization: Bearer <token>" header (401 otherwise).
// - Verifies the access token server-side via supabase.auth.getUser(token).
// - Never trusts frontend-supplied user IDs, emails, or role claims.
// - Enforces single-owner access by comparing verified user.id === OWNER_USER_ID (403 otherwise).
// - Never logs tokens, passwords, or raw authorization headers.
import { env } from '../config/env.js';
import { supabase } from '../config/supabase.js';

export function createAuthenticateMiddleware({
  getClient = () => supabase,
  getOwnerUserId = () => env.ownerUserId,
} = {}) {
  return async function authenticate(req, res, next) {
    const client = getClient();
    const ownerUserId = (getOwnerUserId() ?? '').trim();

    if (!client || !ownerUserId) {
      return res.status(503).json({
        error: {
          message: 'Authentication service is not fully configured on the server.',
        },
      });
    }

    const authHeader = req.headers.authorization;
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        error: {
          message: 'Authentication required. Provide a valid Bearer token.',
        },
      });
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token || /\s/.test(token)) {
      return res.status(401).json({
        error: {
          message: 'Malformed authentication token.',
        },
      });
    }

    try {
      const { data, error } = await client.auth.getUser(token);

      if (error || !data?.user?.id) {
        return res.status(401).json({
          error: {
            message: 'Invalid or expired authentication token.',
          },
        });
      }

      if (data.user.id !== ownerUserId) {
        return res.status(403).json({
          error: {
            message: 'Access denied. This account is not authorized to access Winx.',
          },
        });
      }

      req.user = {
        id: data.user.id,
        email: data.user.email ?? null,
      };

      return next();
    } catch {
      return res.status(401).json({
        error: {
          message: 'Unable to verify authentication token.',
        },
      });
    }
  };
}

export const authenticate = createAuthenticateMiddleware();
export default authenticate;
