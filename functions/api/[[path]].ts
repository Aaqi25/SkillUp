/**
 * Cloudflare Pages Function - Zero Trust Edge API Gateway (/api/*)
 *
 * Responsibilities:
 * 1. Same-origin API proxy from https://<project>.pages.dev/api/* -> Render Express backend.
 * 2. Edge security filtering (method allowlist, path traversal/scanner blocking, payload cap).
 * 3. Optional Cloudflare Rate Limiting binding enforcement on auth, AI, and assessment routes.
 * 4. Injects X-Edge-Secret so the Render Express origin rejects direct public bypass attempts.
 * 5. Preserves Set-Cookie (HttpOnly) and Authorization headers without exposing secrets to the browser.
 */

interface Env {
  BACKEND_ORIGIN: string;
  EDGE_SHARED_SECRET: string;
  REQUIRE_CF_ACCESS_ADMIN?: string;
  RATE_LIMITER?: {
    limit: (options: { key: string }) => Promise<{ success: boolean }>;
  };
}

const ALLOWED_METHODS = new Set(['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS']);
const MAX_BODY_BYTES = 102_400; // 100 KB
const BLOCKED_PATH_PATTERNS = [/\.env/i, /\.git/i, /\.\./, /wp-admin/i, /phpmyadmin/i, /%2e%2e/i, /\.php$/i];
const edgeFallbackRateMap = new Map<string, { count: number; resetAt: number }>();

function checkFallbackRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = edgeFallbackRateMap.get(key);
  if (!entry || now > entry.resetAt) {
    edgeFallbackRateMap.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) return false;
  entry.count += 1;
  return true;
}

function applySecurityHeaders(headers: Headers): void {
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
}

function jsonErrorResponse(status: number, code: string, message: string): Response {
  const headers = new Headers({
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  });
  applySecurityHeaders(headers);
  return new Response(
    JSON.stringify({
      success: false,
      error: { code, message },
    }),
    { status, headers }
  );
}

export const onRequest = async (context: { request: Request; env: Env }): Promise<Response> => {
  const { request, env } = context;

  if (!ALLOWED_METHODS.has(request.method)) {
    return jsonErrorResponse(405, 'METHOD_NOT_ALLOWED', 'HTTP method not allowed.');
  }

  const incomingUrl = new URL(request.url);
  if (BLOCKED_PATH_PATTERNS.some(pattern => pattern.test(incomingUrl.pathname))) {
    return jsonErrorResponse(403, 'EDGE_BLOCKED_PATH', 'Suspicious path blocked at edge.');
  }

  const contentLength = Number(request.headers.get('content-length') || '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return jsonErrorResponse(413, 'PAYLOAD_TOO_LARGE', 'Request payload exceeds 100 KB limit.');
  }

  if (!env.BACKEND_ORIGIN) {
    return jsonErrorResponse(503, 'EDGE_MISCONFIGURED', 'BACKEND_ORIGIN is not configured on Cloudflare Pages.');
  }

  const clientIp = request.headers.get('cf-connecting-ip') || 'unknown';

  const isAdminRoute = incomingUrl.pathname.startsWith('/api/admin') || incomingUrl.pathname === '/api/architecture/status';
  if (isAdminRoute && env.REQUIRE_CF_ACCESS_ADMIN === 'true' && !request.headers.get('cf-access-jwt-assertion')) {
    return jsonErrorResponse(403, 'CF_ACCESS_REQUIRED', 'Cloudflare Zero Trust Access authentication required.');
  }

  // Edge rate limiting (uses Cloudflare Rate Limiting binding if bound, else isolate sliding window)
  const isSensitiveRoute =
    incomingUrl.pathname.startsWith('/api/auth') ||
    incomingUrl.pathname.startsWith('/api/ai') ||
    incomingUrl.pathname.startsWith('/api/assessment') ||
    incomingUrl.pathname.startsWith('/api/reassessment');

  if (isSensitiveRoute) {
    const bucket = incomingUrl.pathname.split('/').slice(0, 3).join('/');
    const key = `${clientIp}:${bucket}`;
    if (env.RATE_LIMITER) {
      const { success } = await env.RATE_LIMITER.limit({ key });
      if (!success) {
        return jsonErrorResponse(429, 'EDGE_RATE_LIMIT_EXCEEDED', 'Too many requests. Please slow down.');
      }
    } else {
      const limit = bucket === '/api/auth' ? 25 : bucket === '/api/ai' ? 35 : 45;
      if (!checkFallbackRateLimit(key, limit, 15 * 60 * 1000)) {
        return jsonErrorResponse(429, 'EDGE_RATE_LIMIT_EXCEEDED', 'Too many requests. Please slow down.');
      }
    }
  }

  const backendBase = env.BACKEND_ORIGIN.replace(/\/+$/, '');
  const targetUrl = `${backendBase}${incomingUrl.pathname}${incomingUrl.search}`;

  const forwardHeaders = new Headers(request.headers);
  // Strip any client-supplied edge/access spoofing headers before re-injecting trusted values
  forwardHeaders.delete('x-edge-secret');
  forwardHeaders.delete('host');
  if (env.EDGE_SHARED_SECRET) {
    forwardHeaders.set('X-Edge-Secret', env.EDGE_SHARED_SECRET);
  }
  forwardHeaders.set('X-Forwarded-Host', incomingUrl.host);
  forwardHeaders.set('CF-Connecting-IP', clientIp);

  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';

  try {
    const upstreamResponse = await fetch(targetUrl, {
      method: request.method,
      headers: forwardHeaders,
      body: hasBody ? request.body : undefined,
      redirect: 'manual',
    });

    const responseHeaders = new Headers(upstreamResponse.headers);
    applySecurityHeaders(responseHeaders);

    return new Response(upstreamResponse.body, {
      status: upstreamResponse.status,
      statusText: upstreamResponse.statusText,
      headers: responseHeaders,
    });
  } catch {
    const headers = new Headers({
      'Content-Type': 'application/json',
      'Retry-After': '10',
    });
    applySecurityHeaders(headers);
    return new Response(
      JSON.stringify({
        success: false,
        error: {
          code: 'BACKEND_WAKING_UP',
          message: 'Backend service is waking up or temporarily unreachable. Please retry in a few seconds.',
        },
      }),
      { status: 503, headers }
    );
  }
};
