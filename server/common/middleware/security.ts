import crypto from 'node:crypto';
import { Request, Response, NextFunction } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { sendError } from '../utils/response.js';
import { AuthenticatedRequest } from './auth.js';
import { db } from '../../db/client.js';
import { isPostgresConfigured } from '../../db/pool.js';

function constantTimeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Resolves the real client IP cleanly behind Cloudflare Pages Function / Render reverse proxies.
 */
export function getClientIp(req: Request): string {
  const cfIp = req.headers['cf-connecting-ip'];
  if (typeof cfIp === 'string' && cfIp.trim()) {
    return cfIp.trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

/**
 * Zero Trust Edge-to-Origin verification middleware.
 * When EDGE_SHARED_SECRET is configured (or REQUIRE_EDGE_SECRET=true in production),
 * rejects direct public hits to the Render origin that bypass the Cloudflare Edge Gateway.
 * Allows /api/health so Render platform health checks continue working.
 */
export function verifyEdgeGateway(req: Request, res: Response, next: NextFunction) {
  if (req.path === '/api/health' || !req.path.startsWith('/api')) {
    return next();
  }

  const expectedSecret = process.env.EDGE_SHARED_SECRET?.trim();
  const requireEdge = process.env.REQUIRE_EDGE_SECRET === 'true';

  if (!expectedSecret) {
    if (requireEdge) {
      return sendError(
        res,
        'Edge gateway security configuration missing.',
        503,
        'EDGE_SECURITY_UNCONFIGURED',
        null,
        'security'
      );
    }
    return next();
  }

  const providedSecret = req.headers['x-edge-secret'];
  if (typeof providedSecret !== 'string' || !constantTimeEquals(providedSecret.trim(), expectedSecret)) {
    return sendError(
      res,
      'Direct origin access denied. Requests must traverse the trusted Cloudflare edge gateway.',
      403,
      'EDGE_GATEWAY_REQUIRED',
      null,
      'security'
    );
  }

  next();
}

/**
 * Optional Cloudflare Access identity verification for admin/internal endpoints
 * if the operator connects a $0 verification card to Cloudflare Zero Trust.
 */
export function verifyOptionalCloudflareAccess(req: Request, res: Response, next: NextFunction) {
  if (process.env.REQUIRE_CF_ACCESS_ADMIN !== 'true') {
    return next();
  }

  const jwtAssertion = req.headers['cf-access-jwt-assertion'];
  const cfEmail = req.headers['cf-access-authenticated-user-email'];
  if (typeof jwtAssertion !== 'string' || !jwtAssertion.trim() || typeof cfEmail !== 'string' || !cfEmail.trim()) {
    return sendError(
      res,
      'Cloudflare Zero Trust Access assertion required for administrative routes.',
      403,
      'CF_ACCESS_REQUIRED',
      null,
      'security'
    );
  }

  const allowedAdminEmails = (process.env.CF_ACCESS_ADMIN_EMAILS || '')
    .split(',')
    .map(e => e.trim().toLowerCase())
    .filter(Boolean);
  if (allowedAdminEmails.length > 0 && !allowedAdminEmails.includes(cfEmail.trim().toLowerCase())) {
    return sendError(res, 'Cloudflare Access identity not authorized for admin routes.', 403, 'CF_ACCESS_FORBIDDEN', null, 'security');
  }

  next();
}

function makeLimiter(opts: { windowMs: number; max: number; code: string; message: string; keyByUser?: boolean }) {
  return rateLimit({
    windowMs: opts.windowMs,
    max: opts.max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => process.env.DISABLE_RATE_LIMIT === 'true',
    keyGenerator: (req: Request) => {
      const authReq = req as AuthenticatedRequest;
      if (opts.keyByUser && authReq.user?.id) {
        return `user:${authReq.user.id}`;
      }
      return `ip:${ipKeyGenerator(getClientIp(req))}`;
    },
    handler: (_req: Request, res: Response) => {
      return sendError(res, opts.message, 429, opts.code, null, 'security');
    },
  });
}

// Endpoint-specific rate limiters
export const authRateLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_AUTH_MAX || 25),
  code: 'AUTH_RATE_LIMIT_EXCEEDED',
  message: 'Too many authentication attempts. Please try again in 15 minutes.',
});

export const aiRateLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_AI_MAX || 30),
  code: 'AI_RATE_LIMIT_EXCEEDED',
  message: 'AI request rate limit exceeded. Please wait before sending more AI requests.',
  keyByUser: true,
});

export const assessmentRateLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_ASSESSMENT_MAX || 40),
  code: 'ASSESSMENT_RATE_LIMIT_EXCEEDED',
  message: 'Assessment rate limit exceeded. Please wait before starting or submitting again.',
  keyByUser: true,
});

/**
 * Persistent per-user daily AI quota enforcement (protects Gemini API quota & prevents abuse).
 * Uses atomic SQL conditional upsert in PostgreSQL mode and synchronous map checks in memory mode.
 */
export function enforceAiDailyQuota(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (process.env.DISABLE_RATE_LIMIT === 'true') {
    return next();
  }

  const user = req.user;
  if (!user) {
    return sendError(res, 'Authentication required', 401, 'UNAUTHORIZED', null, 'ai');
  }

  if (user.role === 'admin') {
    return next();
  }

  const dailyLimit = Number(process.env.AI_DAILY_QUOTA || 25);
  const dateKey = new Date().toISOString().slice(0, 10);

  if (!isPostgresConfigured()) {
    const used = db.getAiDailyUsage(user.id, dateKey);
    if (used >= dailyLimit) {
      return sendError(
        res,
        `Daily AI quota reached (${dailyLimit} requests/day). Resets at 00:00 UTC.`,
        429,
        'AI_DAILY_QUOTA_EXCEEDED',
        { dailyLimit, used, date: dateKey },
        'ai'
      );
    }
    const updatedCount = db.incrementAiDailyUsage(user.id, dateKey);
    res.setHeader('X-AI-Quota-Limit', String(dailyLimit));
    res.setHeader('X-AI-Quota-Remaining', String(Math.max(0, dailyLimit - updatedCount)));
    return next();
  }

  db.tryConsumeAiDailyQuota(user.id, dateKey, dailyLimit)
    .then(({ allowed, used }) => {
      if (!allowed) {
        sendError(
          res,
          `Daily AI quota reached (${dailyLimit} requests/day). Resets at 00:00 UTC.`,
          429,
          'AI_DAILY_QUOTA_EXCEEDED',
          { dailyLimit, used, date: dateKey },
          'ai'
        );
        return;
      }
      res.setHeader('X-AI-Quota-Limit', String(dailyLimit));
      res.setHeader('X-AI-Quota-Remaining', String(Math.max(0, dailyLimit - used)));
      next();
    })
    .catch(err => next(err));
}
