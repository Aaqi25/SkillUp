import { Request, Response, NextFunction } from 'express';
import { sendError } from '../../common/utils/response.js';
import { getClientIp } from '../../common/middleware/security.js';

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const VERIFY_TIMEOUT_MS = 5000;
const MAX_TURNSTILE_TOKEN_LENGTH = 2048;

export type TurnstileAction = 'login' | 'register';

export interface TurnstileVerificationResult {
  ok: boolean;
  statusCode: number;
  code: string;
  message: string;
}

interface SiteverifyOutcome {
  success?: boolean;
  hostname?: string;
  action?: string;
  'error-codes'?: string[];
}

function getExpectedHostnames(): string[] {
  const raw = process.env.TURNSTILE_EXPECTED_HOSTNAME?.trim();
  if (!raw) return [];
  return raw
    .split(',')
    .map(h => h.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Verifies a Cloudflare Turnstile token server-side against Cloudflare's Siteverify API:
 * - Requires TURNSTILE_SECRET and TURNSTILE_EXPECTED_HOSTNAME in production (fail-closed).
 * - Validates success === true, hostname matches TURNSTILE_EXPECTED_HOSTNAME, and action matches expectedAction.
 * - Never exposes TURNSTILE_SECRET or tokens in logs or error responses.
 */
export async function verifyTurnstileToken(
  token: unknown,
  expectedAction: TurnstileAction,
  remoteIp?: string
): Promise<TurnstileVerificationResult> {
  const secret = process.env.TURNSTILE_SECRET?.trim();
  const expectedHostnames = getExpectedHostnames();
  const isProd = process.env.NODE_ENV === 'production';

  if (!secret) {
    if (isProd) {
      return {
        ok: false,
        statusCode: 503,
        code: 'TURNSTILE_UNCONFIGURED',
        message: 'Security verification is not configured on the server.',
      };
    }
    if (process.env.NODE_ENV === 'test' || process.env.DISABLE_TURNSTILE === 'true') {
      return { ok: true, statusCode: 200, code: 'OK', message: 'Turnstile bypassed in test mode.' };
    }
    return {
      ok: false,
      statusCode: 503,
      code: 'TURNSTILE_UNCONFIGURED',
      message: 'TURNSTILE_SECRET is not configured.',
    };
  }

  if (expectedHostnames.length === 0) {
    if (isProd || process.env.NODE_ENV !== 'test') {
      return {
        ok: false,
        statusCode: 503,
        code: 'TURNSTILE_UNCONFIGURED',
        message: 'TURNSTILE_EXPECTED_HOSTNAME is not configured on the server.',
      };
    }
  }

  if (typeof token !== 'string') {
    return {
      ok: false,
      statusCode: 400,
      code: 'TURNSTILE_TOKEN_MISSING',
      message: 'Security verification challenge is required.',
    };
  }

  const trimmedToken = token.trim();
  if (trimmedToken.length === 0) {
    return {
      ok: false,
      statusCode: 400,
      code: 'TURNSTILE_TOKEN_MISSING',
      message: 'Security verification challenge is required.',
    };
  }

  if (trimmedToken.length > MAX_TURNSTILE_TOKEN_LENGTH) {
    return {
      ok: false,
      statusCode: 400,
      code: 'TURNSTILE_TOKEN_INVALID',
      message: 'Security verification token is invalid.',
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), VERIFY_TIMEOUT_MS);

  try {
    const form = new URLSearchParams();
    form.set('secret', secret);
    form.set('response', trimmedToken);
    if (remoteIp && remoteIp !== 'unknown') {
      form.set('remoteip', remoteIp);
    }

    const res = await fetch(SITEVERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      signal: controller.signal,
    });

    if (!res.ok) {
      return {
        ok: false,
        statusCode: 503,
        code: 'TURNSTILE_UNAVAILABLE',
        message: 'Security verification service returned an error. Please try again.',
      };
    }

    const outcome = (await res.json()) as SiteverifyOutcome;

    if (outcome?.success !== true) {
      return {
        ok: false,
        statusCode: 403,
        code: 'TURNSTILE_VERIFICATION_FAILED',
        message: 'Security verification failed. Please retry the challenge.',
      };
    }

    if (expectedHostnames.length > 0) {
      const actualHostname = typeof outcome.hostname === 'string' ? outcome.hostname.trim().toLowerCase() : '';
      if (!actualHostname || !expectedHostnames.includes(actualHostname)) {
        return {
          ok: false,
          statusCode: 403,
          code: 'TURNSTILE_HOSTNAME_MISMATCH',
          message: 'Security verification failed: invalid origin hostname.',
        };
      }
    }

    const actualAction = typeof outcome.action === 'string' ? outcome.action.trim() : '';
    if (!actualAction || actualAction !== expectedAction) {
      return {
        ok: false,
        statusCode: 403,
        code: 'TURNSTILE_ACTION_MISMATCH',
        message: 'Security verification failed: invalid challenge action.',
      };
    }

    return { ok: true, statusCode: 200, code: 'OK', message: 'Verified' };
  } catch (err) {
    console.error('[Turnstile] Siteverify request failed:', err instanceof Error ? err.name : 'Error');
    return {
      ok: false,
      statusCode: 503,
      code: 'TURNSTILE_UNAVAILABLE',
      message: 'Unable to reach security verification service. Please try again.',
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Express middleware factory that validates req.body.turnstileToken against
 * the configured expected hostname and endpoint-specific Turnstile action.
 */
export function requireTurnstile(expectedAction: TurnstileAction) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const token = req.body?.turnstileToken;
    const result = await verifyTurnstileToken(token, expectedAction, getClientIp(req));
    if (!result.ok) {
      return sendError(res, result.message, result.statusCode, result.code, null, 'auth');
    }
    next();
  };
}
