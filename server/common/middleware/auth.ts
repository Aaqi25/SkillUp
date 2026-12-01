import { Request, Response, NextFunction } from 'express';
import { sendError } from '../utils/response.js';
import { verifySessionToken, hashToken } from '../../modules/auth/authService.js';
import { db } from '../../db/client.js';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
    role: string;
  };
}

export const SESSION_COOKIE_NAME = 'skillup_token';

/**
 * Extracts session token from Authorization: Bearer header or HttpOnly 'skillup_token' cookie.
 */
export function extractSessionToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && /^Bearer\s+/i.test(authHeader)) {
    const bearer = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (bearer) return bearer;
  }

  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    const cookies = cookieHeader.split(';');
    for (const part of cookies) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      const name = part.slice(0, idx).trim();
      if (name === SESSION_COOKIE_NAME) {
        const val = decodeURIComponent(part.slice(idx + 1).trim());
        if (val) return val;
      }
    }
  }

  return null;
}

/**
 * Strict authentication middleware:
 * 1. Extracts token from Bearer header or 'skillup_token' HttpOnly cookie.
 * 2. Checks persistent token revocation store (DB + memory).
 * 3. Cryptographically verifies HMAC signature and expiration timestamp.
 * 4. Confirms user exists in database.
 * 5. Injects verified user context onto req.user.
 */
export function authenticate(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const token = extractSessionToken(req);

  if (!token) {
    return sendError(
      res,
      'Authentication required. Please provide a valid Authorization header or session cookie.',
      401,
      'UNAUTHORIZED',
      null,
      'auth'
    );
  }

  if (db.isTokenHashRevoked(hashToken(token))) {
    return sendError(res, 'Session token has been revoked', 401, 'TOKEN_REVOKED', null, 'auth');
  }

  const payload = verifySessionToken(token);
  if (!payload) {
    return sendError(res, 'Session token expired or invalid signature', 401, 'INVALID_OR_EXPIRED_TOKEN', null, 'auth');
  }

  const user = db.getUser(payload.userId);
  if (!user) {
    return sendError(res, 'Authenticated user account not found', 401, 'ACCOUNT_NOT_FOUND', null, 'auth');
  }

  req.user = {
    id: user.id,
    email: user.email,
    role: user.role,
  };

  next();
}

/**
 * Alias for authenticate for standardized route ergonomics.
 */
export const requireAuth = authenticate;

/**
 * Role-based access control middleware (Zero Trust authorization check).
 */
export function requireRole(...allowedRoles: string[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return sendError(res, 'Authentication required', 401, 'UNAUTHORIZED', null, 'auth');
    }
    if (!allowedRoles.includes(req.user.role)) {
      return sendError(
        res,
        'Forbidden: insufficient role privileges for this resource.',
        403,
        'FORBIDDEN_ROLE',
        null,
        'auth'
      );
    }
    next();
  };
}

/**
 * Optional authentication: populates req.user if a valid, non-revoked token exists.
 */
export function optionalAuthenticate(req: AuthenticatedRequest, _res: Response, next: NextFunction) {
  const token = extractSessionToken(req);
  if (!token) {
    return next();
  }

  if (db.isTokenHashRevoked(hashToken(token))) {
    return next();
  }

  const payload = verifySessionToken(token);
  if (payload) {
    const user = db.getUser(payload.userId);
    if (user) {
      req.user = {
        id: user.id,
        email: user.email,
        role: user.role,
      };
    }
  }

  next();
}
