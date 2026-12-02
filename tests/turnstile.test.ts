/**
 * SkillUp AI - Cloudflare Turnstile Bot Protection Tests
 * Verifies:
 * 1. Missing turnstileToken is rejected (400) before login/register processing.
 * 2. Invalid token (Siteverify success: false) is rejected (403).
 * 3. Wrong hostname is rejected (403 TURNSTILE_HOSTNAME_MISMATCH).
 * 4. Missing hostname in Siteverify response is rejected (403 TURNSTILE_HOSTNAME_MISMATCH).
 * 5. Wrong action (e.g. login token on /register, register token on /login) is rejected (403 TURNSTILE_ACTION_MISMATCH).
 * 6. Missing action in Siteverify response is rejected (403 TURNSTILE_ACTION_MISMATCH).
 * 7. Siteverify network / HTTP outage fails safely (503) without exposing TURNSTILE_SECRET.
 * 8. Valid hostname and endpoint-specific action permit registration & login (200).
 * 9. Missing TURNSTILE_SECRET or TURNSTILE_EXPECTED_HOSTNAME in production fails closed (503).
 * 10. Removed /api/auth/demo-login returns 404 without issuing a session while normal login still works.
 * 11. Oversized tokens (> 2048 trimmed chars) are rejected (400 TURNSTILE_TOKEN_INVALID) before calling fetch.
 * 12. Exhaustive local token input validation (empty, whitespace, non-string, 2048 boundary) never calls fetch when invalid.
 * 13. Expired token (timeout-or-duplicate), Siteverify AbortError timeout, and malformed 200 non-JSON fail safely.
 * 14. Comma-separated TURNSTILE_EXPECTED_HOSTNAME allowlist & empty/whitespace hostname fail-closed in production.
 * 15. Production ignores DISABLE_TURNSTILE=true and non-production modes preserve intended behavior.
 * 16. Frontend Turnstile script loader handles load, failure, retry, concurrency, already-loaded, and stale DOM recovery.
 */

import assert from 'node:assert';
import http from 'node:http';
import express from 'express';
import { authRouter } from '../server/modules/auth/routes.js';
import { errorHandler } from '../server/common/middleware/errorHandler.js';
import { db } from '../server/db/client.js';
import {
  createTurnstileScriptLoader,
  TURNSTILE_SCRIPT_ID,
  TURNSTILE_SCRIPT_SRC,
  TurnstileApi,
  TurnstileScriptElementLike,
} from '../src/components/auth/turnstileScriptLoader.js';

export async function runTurnstileTests(): Promise<void> {
  console.log('\n--- Running Cloudflare Turnstile Security Tests ---');

  const prevSecret = process.env.TURNSTILE_SECRET;
  const prevHostname = process.env.TURNSTILE_EXPECTED_HOSTNAME;
  const prevNodeEnv = process.env.NODE_ENV;
  const prevDisableTurnstile = process.env.DISABLE_TURNSTILE;
  const origFetch = globalThis.fetch;

  const restoreEnv = (k: string, v: string | undefined) => {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  };

  const mockSiteverify = (responder: (body: string) => Response | Promise<Response>) => {
    globalThis.fetch = (async (input: any, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (url.includes('challenges.cloudflare.com/turnstile/v0/siteverify')) {
        return responder(String(init?.body || ''));
      }
      return origFetch(input, init);
    }) as typeof fetch;
  };

  db.resetForTesting({ seedMemory: true });

  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRouter);
  app.use(errorHandler);

  const server = http.createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as any).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    process.env.NODE_ENV = 'test';
    process.env.TURNSTILE_SECRET = 'test_turnstile_secret_never_exposed';
    process.env.TURNSTILE_EXPECTED_HOSTNAME = 'skillup-backend-zs7v.onrender.com';

    // 1. Missing token rejected BEFORE register/login logic
    const regNoToken = await origFetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'bad', password: '123', fullName: 'X' }),
    });
    assert.strictEqual(regNoToken.status, 400);
    assert.strictEqual(((await regNoToken.json()) as any).error?.code, 'TURNSTILE_TOKEN_MISSING');

    const loginNoToken = await origFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'student@skillup.ai', password: 'StudentPass123!' }),
    });
    assert.strictEqual(loginNoToken.status, 400);
    assert.strictEqual(((await loginNoToken.json()) as any).error?.code, 'TURNSTILE_TOKEN_MISSING');
    console.log('✓ Turnstile Test 1 Passed: Missing token rejected (400) before auth processing');

    // 2. Invalid token (success: false) rejected (403)
    mockSiteverify(
      () =>
        new Response(JSON.stringify({ success: false, 'error-codes': ['invalid-input-response'] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
    );

    const regBadToken = await origFetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'bot@example.com',
        password: 'Password123!',
        fullName: 'Bot User',
        turnstileToken: 'forged-token',
      }),
    });
    assert.strictEqual(regBadToken.status, 403);
    assert.strictEqual(((await regBadToken.json()) as any).error?.code, 'TURNSTILE_VERIFICATION_FAILED');
    assert.strictEqual(db.getUserByEmail('bot@example.com'), undefined, 'Failed Turnstile must not create user');
    console.log('✓ Turnstile Test 2 Passed: Invalid Turnstile token rejected (403) and user not created');

    // 3. Wrong hostname rejected (403)
    mockSiteverify(
      () =>
        new Response(
          JSON.stringify({
            success: true,
            hostname: 'evil-phishing.example.com',
            action: 'register',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
    );
    const regWrongHost = await origFetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'wronghost@example.com',
        password: 'Password123!',
        fullName: 'Wrong Host',
        turnstileToken: 'token-wrong-host',
      }),
    });
    assert.strictEqual(regWrongHost.status, 403);
    assert.strictEqual(((await regWrongHost.json()) as any).error?.code, 'TURNSTILE_HOSTNAME_MISMATCH');
    assert.strictEqual(db.getUserByEmail('wronghost@example.com'), undefined);
    console.log('✓ Turnstile Test 3 Passed: Wrong hostname rejected (403 TURNSTILE_HOSTNAME_MISMATCH)');

    // 4. Missing hostname in Siteverify response rejected (403)
    mockSiteverify(
      () =>
        new Response(JSON.stringify({ success: true, action: 'login' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
    );
    const loginMissingHost = await origFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'student@skillup.ai',
        password: 'StudentPass123!',
        turnstileToken: 'token-missing-host',
      }),
    });
    assert.strictEqual(loginMissingHost.status, 403);
    assert.strictEqual(((await loginMissingHost.json()) as any).error?.code, 'TURNSTILE_HOSTNAME_MISMATCH');
    console.log('✓ Turnstile Test 4 Passed: Missing hostname in Siteverify response rejected (403)');

    // 5. Wrong action rejected on both /register and /login (403)
    mockSiteverify(
      () =>
        new Response(
          JSON.stringify({
            success: true,
            hostname: 'skillup-backend-zs7v.onrender.com',
            action: 'login',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
    );
    const regWithLoginAction = await origFetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'wrongaction@example.com',
        password: 'Password123!',
        fullName: 'Wrong Action',
        turnstileToken: 'login-action-token',
      }),
    });
    assert.strictEqual(regWithLoginAction.status, 403);
    assert.strictEqual(((await regWithLoginAction.json()) as any).error?.code, 'TURNSTILE_ACTION_MISMATCH');

    mockSiteverify(
      () =>
        new Response(
          JSON.stringify({
            success: true,
            hostname: 'skillup-backend-zs7v.onrender.com',
            action: 'register',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
    );
    const loginWithRegisterAction = await origFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'student@skillup.ai',
        password: 'StudentPass123!',
        turnstileToken: 'register-action-token',
      }),
    });
    assert.strictEqual(loginWithRegisterAction.status, 403);
    assert.strictEqual(((await loginWithRegisterAction.json()) as any).error?.code, 'TURNSTILE_ACTION_MISMATCH');
    console.log('✓ Turnstile Test 5 Passed: Cross-endpoint action reuse rejected (403 TURNSTILE_ACTION_MISMATCH)');

    // 6. Missing action in Siteverify response rejected (403)
    mockSiteverify(
      () =>
        new Response(
          JSON.stringify({
            success: true,
            hostname: 'skillup-backend-zs7v.onrender.com',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
    );
    const loginMissingAction = await origFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'student@skillup.ai',
        password: 'StudentPass123!',
        turnstileToken: 'missing-action-token',
      }),
    });
    assert.strictEqual(loginMissingAction.status, 403);
    assert.strictEqual(((await loginMissingAction.json()) as any).error?.code, 'TURNSTILE_ACTION_MISMATCH');
    console.log('✓ Turnstile Test 6 Passed: Missing action in Siteverify response rejected (403)');

    // 7. Siteverify network / upstream HTTP outage handled safely (503) without leaking secret
    mockSiteverify(() => {
      throw new Error(`Upstream network error with secret=${process.env.TURNSTILE_SECRET}`);
    });
    const loginNetErr = await origFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'student@skillup.ai',
        password: 'StudentPass123!',
        turnstileToken: 'valid-looking-token',
      }),
    });
    assert.strictEqual(loginNetErr.status, 503);
    assert.strictEqual(((await loginNetErr.json()) as any).error?.code, 'TURNSTILE_UNAVAILABLE');

    mockSiteverify(() => new Response('Bad Gateway', { status: 502 }));
    const regHttpErr = await origFetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'outage@example.com',
        password: 'Password123!',
        fullName: 'Outage User',
        turnstileToken: 'valid-looking-token',
      }),
    });
    assert.strictEqual(regHttpErr.status, 503);
    const outageText = await regHttpErr.text();
    assert.strictEqual(outageText.includes('test_turnstile_secret_never_exposed'), false);
    console.log('✓ Turnstile Test 7 Passed: Siteverify network/HTTP outages fail safely (503) without leaking secret');

    // 8. Valid hostname and endpoint-specific action permit registration & login
    let capturedBody = '';
    mockSiteverify(body => {
      capturedBody = body;
      const isRegister = body.includes('reg-valid-token');
      return new Response(
        JSON.stringify({
          success: true,
          hostname: 'SkillUp-Backend-ZS7V.onrender.com', // verifies case-insensitive hostname match
          action: isRegister ? 'register' : 'login',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const email = `turnstile.${Date.now()}@university.edu`;
    const regOk = await origFetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password: 'Password123!',
        fullName: 'Verified Student',
        turnstileToken: 'reg-valid-token-123',
      }),
    });
    assert.strictEqual(regOk.status, 200);
    assert.ok(capturedBody.includes('secret=test_turnstile_secret_never_exposed'));
    assert.ok(capturedBody.includes('response=reg-valid-token-123'));

    const loginOk = await origFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password: 'Password123!',
        turnstileToken: 'login-valid-token-456',
      }),
    });
    assert.strictEqual(loginOk.status, 200);
    assert.ok(((await loginOk.json()) as any).data?.token, 'Successful login must return session token');
    console.log('✓ Turnstile Test 8 Passed: Valid hostname & endpoint-specific action permit registration & login');

    // 9. Production missing TURNSTILE_SECRET or TURNSTILE_EXPECTED_HOSTNAME fails closed (503)
    process.env.NODE_ENV = 'production';
    delete process.env.TURNSTILE_SECRET;
    const prodNoSecret = await origFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'Password123!', turnstileToken: 'any' }),
    });
    assert.strictEqual(prodNoSecret.status, 503);
    assert.strictEqual(((await prodNoSecret.json()) as any).error?.code, 'TURNSTILE_UNCONFIGURED');

    process.env.TURNSTILE_SECRET = 'prod_secret_configured';
    delete process.env.TURNSTILE_EXPECTED_HOSTNAME;
    const prodNoHostname = await origFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'Password123!', turnstileToken: 'any' }),
    });
    assert.strictEqual(prodNoHostname.status, 503);
    assert.strictEqual(((await prodNoHostname.json()) as any).error?.code, 'TURNSTILE_UNCONFIGURED');
    console.log('✓ Turnstile Test 9 Passed: Production missing secret or expected hostname fails closed (503)');

    // 10. /api/auth/demo-login is removed (404, no session) while normal Turnstile-protected login still works
    process.env.NODE_ENV = 'test';
    process.env.TURNSTILE_SECRET = 'test_turnstile_secret_never_exposed';
    process.env.TURNSTILE_EXPECTED_HOSTNAME = 'skillup-backend-zs7v.onrender.com';

    const demoRemoved = await origFetch(`${baseUrl}/api/auth/demo-login`, { method: 'POST' });
    assert.strictEqual(demoRemoved.status, 404, 'Removed /api/auth/demo-login must return 404');
    const demoSetCookie = demoRemoved.headers.get('set-cookie') || '';
    assert.strictEqual(demoSetCookie.includes('skillup_session'), false, 'Removed endpoint must not set session cookie');

    mockSiteverify(
      () =>
        new Response(
          JSON.stringify({
            success: true,
            hostname: 'skillup-backend-zs7v.onrender.com',
            action: 'login',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
    );
    const normalLogin = await origFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'student@skillup.ai',
        password: 'StudentPass123!',
        turnstileToken: 'normal-login-valid-token',
      }),
    });
    assert.strictEqual(normalLogin.status, 200, 'Normal Turnstile-protected login must continue to succeed');
    const normalLoginJson = (await normalLogin.json()) as any;
    assert.ok(normalLoginJson.data?.token, 'Normal login must issue a session token');
    assert.strictEqual(normalLoginJson.data?.user?.email, 'student@skillup.ai');
    console.log('✓ Turnstile Test 10 Passed: /api/auth/demo-login removed (404) & normal Turnstile login verified');

    // 11. Oversized tokens (> 2048 trimmed chars) are rejected with 400 TURNSTILE_TOKEN_INVALID without calling fetch
    let siteverifyCalls = 0;
    mockSiteverify(() => {
      siteverifyCalls += 1;
      return new Response(
        JSON.stringify({
          success: true,
          hostname: 'skillup-backend-zs7v.onrender.com',
          action: 'login',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const oversizedLogin = await origFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'student@skillup.ai',
        password: 'StudentPass123!',
        turnstileToken: 'a'.repeat(2049),
      }),
    });
    assert.strictEqual(oversizedLogin.status, 400);
    assert.strictEqual(((await oversizedLogin.json()) as any).error?.code, 'TURNSTILE_TOKEN_INVALID');

    const oversizedRegister = await origFetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'oversized@example.com',
        password: 'Password123!',
        fullName: 'Oversized User',
        turnstileToken: ` ${'b'.repeat(2049)} `,
      }),
    });
    assert.strictEqual(oversizedRegister.status, 400);
    assert.strictEqual(((await oversizedRegister.json()) as any).error?.code, 'TURNSTILE_TOKEN_INVALID');
    assert.strictEqual(siteverifyCalls, 0, 'Siteverify fetch must not be called for oversized tokens');

    // Boundary: trimmed length === 2048 passes local length guard and reaches Siteverify
    const boundaryLogin = await origFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'student@skillup.ai',
        password: 'StudentPass123!',
        turnstileToken: `  ${'c'.repeat(2048)}  `,
      }),
    });
    assert.strictEqual(boundaryLogin.status, 200);
    assert.strictEqual(siteverifyCalls, 1, 'Trimmed 2048-char token should reach Siteverify');
    console.log('✓ Turnstile Test 11 Passed: Oversized tokens (>2048) rejected (400 TURNSTILE_TOKEN_INVALID) without calling fetch');

    // 12. Exhaustive local token input validation (empty, whitespace-only, non-string 123 / {}, exact 2048)
    let localInvalidCalls = 0;
    mockSiteverify(() => {
      localInvalidCalls += 1;
      return new Response(
        JSON.stringify({
          success: true,
          hostname: 'skillup-backend-zs7v.onrender.com',
          action: 'login',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const invalidInputs: unknown[] = ['', '   \t\n  ', 123, {}];
    for (const invalidToken of invalidInputs) {
      const resp = await origFetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'student@skillup.ai',
          password: 'StudentPass123!',
          turnstileToken: invalidToken,
        }),
      });
      assert.strictEqual(resp.status, 400);
      assert.strictEqual(((await resp.json()) as any).error?.code, 'TURNSTILE_TOKEN_MISSING');
    }
    assert.strictEqual(localInvalidCalls, 0, 'Invalid local inputs must never invoke Siteverify fetch');

    const exact2048 = await origFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'student@skillup.ai',
        password: 'StudentPass123!',
        turnstileToken: 't'.repeat(2048),
      }),
    });
    assert.strictEqual(exact2048.status, 200);
    assert.strictEqual(localInvalidCalls, 1, 'Exact 2048-char token should reach Siteverify once');
    console.log('✓ Turnstile Test 12 Passed: Empty, whitespace, non-string (123/{}), and 2048-char boundary validated');

    // 13. Expired/duplicate token, Siteverify timeout (AbortError), and malformed 200 non-JSON response
    mockSiteverify(
      () =>
        new Response(JSON.stringify({ success: false, 'error-codes': ['timeout-or-duplicate'] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
    );
    const expiredRes = await origFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'student@skillup.ai',
        password: 'StudentPass123!',
        turnstileToken: 'expired-duplicate-token',
      }),
    });
    assert.strictEqual(expiredRes.status, 403);
    const expiredBody = await expiredRes.text();
    const expiredJson = JSON.parse(expiredBody);
    assert.strictEqual(expiredJson.error?.code, 'TURNSTILE_VERIFICATION_FAILED');
    assert.strictEqual(expiredJson.data, undefined);
    assert.strictEqual(expiredBody.includes('timeout-or-duplicate'), false);
    assert.strictEqual((expiredRes.headers.get('set-cookie') || '').includes('skillup_session'), false);

    // Timeout / AbortError simulation + verify AbortSignal is attached
    let receivedAbortSignal = false;
    globalThis.fetch = (async (input: any, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (url.includes('challenges.cloudflare.com/turnstile/v0/siteverify')) {
        receivedAbortSignal = init?.signal instanceof AbortSignal;
        const abortErr = new Error('The operation was aborted due to timeout');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      return origFetch(input, init);
    }) as typeof fetch;

    const timeoutRes = await origFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'student@skillup.ai',
        password: 'StudentPass123!',
        turnstileToken: 'timeout-token',
      }),
    });
    assert.strictEqual(receivedAbortSignal, true, 'Siteverify fetch must pass an AbortSignal');
    assert.strictEqual(timeoutRes.status, 503);
    const timeoutText = await timeoutRes.text();
    assert.strictEqual(JSON.parse(timeoutText).error?.code, 'TURNSTILE_UNAVAILABLE');
    assert.strictEqual(timeoutText.includes('test_turnstile_secret_never_exposed'), false);

    // Malformed non-JSON despite HTTP 200
    mockSiteverify(
      () =>
        new Response('<html>Upstream Proxy Error</html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        })
    );
    const malformedRes = await origFetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'malformed@example.com',
        password: 'Password123!',
        fullName: 'Malformed Test',
        turnstileToken: 'malformed-json-token',
      }),
    });
    assert.strictEqual(malformedRes.status, 503);
    const malformedText = await malformedRes.text();
    assert.strictEqual(JSON.parse(malformedText).error?.code, 'TURNSTILE_UNAVAILABLE');
    assert.strictEqual(malformedText.includes('Upstream Proxy Error'), false);
    console.log('✓ Turnstile Test 13 Passed: Expired token (403), AbortError timeout (503), & non-JSON 200 (503) handled safely');

    // 14. Comma-separated TURNSTILE_EXPECTED_HOSTNAME allowlist & empty/whitespace fail-closed in prod
    process.env.TURNSTILE_EXPECTED_HOSTNAME = 'skillup-backend-zs7v.onrender.com, skillup-frontend.pages.dev';
    let requestedHost = 'skillup-frontend.pages.dev';
    mockSiteverify(
      () =>
        new Response(
          JSON.stringify({
            success: true,
            hostname: requestedHost,
            action: 'login',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
    );

    const pagesAllowed = await origFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'student@skillup.ai',
        password: 'StudentPass123!',
        turnstileToken: 'pages-host-token',
      }),
    });
    assert.strictEqual(pagesAllowed.status, 200);

    requestedHost = 'SkillUp-Backend-ZS7V.onrender.com';
    const renderAllowed = await origFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'student@skillup.ai',
        password: 'StudentPass123!',
        turnstileToken: 'render-host-token',
      }),
    });
    assert.strictEqual(renderAllowed.status, 200);

    requestedHost = 'unlisted-host.example.com';
    const unlistedRejected = await origFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'student@skillup.ai',
        password: 'StudentPass123!',
        turnstileToken: 'unlisted-host-token',
      }),
    });
    assert.strictEqual(unlistedRejected.status, 403);
    assert.strictEqual(((await unlistedRejected.json()) as any).error?.code, 'TURNSTILE_HOSTNAME_MISMATCH');

    process.env.NODE_ENV = 'production';
    process.env.TURNSTILE_EXPECTED_HOSTNAME = ' ,  ';
    const prodWhitespaceHost = await origFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'student@skillup.ai',
        password: 'StudentPass123!',
        turnstileToken: 'any-token',
      }),
    });
    assert.strictEqual(prodWhitespaceHost.status, 503);
    assert.strictEqual(((await prodWhitespaceHost.json()) as any).error?.code, 'TURNSTILE_UNCONFIGURED');
    console.log('✓ Turnstile Test 14 Passed: Comma-separated hostname allowlist & empty hostname fail-closed verified');

    // 15. Production security: DISABLE_TURNSTILE=true cannot disable Turnstile in production; dev fails closed without secret
    process.env.NODE_ENV = 'production';
    process.env.DISABLE_TURNSTILE = 'true';
    delete process.env.TURNSTILE_SECRET;
    process.env.TURNSTILE_EXPECTED_HOSTNAME = 'skillup-backend-zs7v.onrender.com';

    const prodDisableNoSecret = await origFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'student@skillup.ai', password: 'StudentPass123!' }),
    });
    assert.strictEqual(prodDisableNoSecret.status, 503);
    assert.strictEqual(((await prodDisableNoSecret.json()) as any).error?.code, 'TURNSTILE_UNCONFIGURED');

    process.env.TURNSTILE_SECRET = 'test_turnstile_secret_never_exposed';
    const prodDisableWithSecret = await origFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'student@skillup.ai', password: 'StudentPass123!' }),
    });
    assert.strictEqual(prodDisableWithSecret.status, 400);
    assert.strictEqual(((await prodDisableWithSecret.json()) as any).error?.code, 'TURNSTILE_TOKEN_MISSING');

    process.env.NODE_ENV = 'development';
    delete process.env.DISABLE_TURNSTILE;
    delete process.env.TURNSTILE_SECRET;
    const devNoSecret = await origFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'student@skillup.ai', password: 'StudentPass123!' }),
    });
    assert.strictEqual(devNoSecret.status, 503);
    assert.strictEqual(((await devNoSecret.json()) as any).error?.code, 'TURNSTILE_UNCONFIGURED');

    process.env.NODE_ENV = 'test';
    const testBypass = await origFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'student@skillup.ai', password: 'StudentPass123!' }),
    });
    assert.strictEqual(testBypass.status, 200);
    console.log('✓ Turnstile Test 15 Passed: DISABLE_TURNSTILE=true ignored in production & non-production modes verified');

    // 16. Frontend Turnstile script-loader recovery, deduplication, failure cleanup, and retry tests
    let fakeTurnstile: TurnstileApi | undefined;
    let fakeDomScripts: Array<
      TurnstileScriptElementLike & {
        emit: (type: 'load' | 'error') => void;
      }
    > = [];
    let appendedCount = 0;

    const createFakeScript = () => {
      const listeners: Record<'load' | 'error', Array<() => void>> = { load: [], error: [] };
      const el: TurnstileScriptElementLike & { emit: (type: 'load' | 'error') => void } = {
        id: '',
        src: '',
        async: false,
        defer: false,
        dataset: {},
        addEventListener: (type, fn) => {
          listeners[type].push(fn);
        },
        removeEventListener: (type, fn) => {
          listeners[type] = listeners[type].filter(cb => cb !== fn);
        },
        remove: () => {
          fakeDomScripts = fakeDomScripts.filter(s => s !== el);
        },
        emit: type => {
          for (const cb of [...listeners[type]]) cb();
        },
      };
      return el;
    };

    const loader = createTurnstileScriptLoader({
      getTurnstile: () => fakeTurnstile,
      getScriptById: id => fakeDomScripts.find(s => s.id === id) || null,
      createScript: createFakeScript,
      appendScript: script => {
        appendedCount += 1;
        fakeDomScripts.push(script as any);
      },
    });

    // 16a. Script failure removes failed script element cleanly
    const failedLoadPromise = loader.load();
    assert.strictEqual(appendedCount, 1);
    assert.strictEqual(fakeDomScripts.length, 1);
    assert.strictEqual(fakeDomScripts[0].src, TURNSTILE_SCRIPT_SRC);
    fakeDomScripts[0].emit('error');
    await assert.rejects(failedLoadPromise, /Unable to load Cloudflare security verification/);
    assert.strictEqual(fakeDomScripts.length, 0, 'Failed script element must be removed from DOM');

    // 16b. Stale previously failed script in DOM is cleared and retried; concurrent delayed loads share 1 script
    const staleFailedScript = createFakeScript();
    staleFailedScript.id = TURNSTILE_SCRIPT_ID;
    staleFailedScript.dataset.turnstileState = 'error';
    fakeDomScripts.push(staleFailedScript);

    const loginLoad = loader.load();
    const registerLoad = loader.load();
    assert.strictEqual(appendedCount, 2, 'Concurrent loads during navigation must append only one new script');
    assert.strictEqual(fakeDomScripts.length, 1, 'Stale failed script must be replaced by a single active script');

    const mockApi: TurnstileApi = {
      render: () => 'widget_1',
      reset: () => {},
      remove: () => {},
    };
    fakeTurnstile = mockApi;
    fakeDomScripts[0].emit('load');
    const [resolvedLoginApi, resolvedRegisterApi] = await Promise.all([loginLoad, registerLoad]);
    assert.strictEqual(resolvedLoginApi, mockApi);
    assert.strictEqual(resolvedRegisterApi, mockApi);

    // 16c. Already-loaded Turnstile resolves immediately without inserting another script
    const alreadyLoadedApi = await loader.load();
    assert.strictEqual(alreadyLoadedApi, mockApi);
    assert.strictEqual(appendedCount, 2, 'Already-loaded Turnstile must not insert another script');

    // 16d. Script load event without window.turnstile fails safely and cleans up
    fakeTurnstile = undefined;
    fakeDomScripts = [];
    loader.resetForTesting();
    const missingGlobalLoad = loader.load();
    assert.strictEqual(appendedCount, 3);
    fakeDomScripts[0].emit('load');
    await assert.rejects(missingGlobalLoad, /failed to initialize/);
    assert.strictEqual(fakeDomScripts.length, 0, 'Uninitialized script must be removed for future retry');
    console.log('✓ Turnstile Test 16 Passed: Script loader deduplication, error cleanup, retry, & navigation recovery verified');
  } finally {
    globalThis.fetch = origFetch;
    restoreEnv('TURNSTILE_SECRET', prevSecret);
    restoreEnv('TURNSTILE_EXPECTED_HOSTNAME', prevHostname);
    restoreEnv('NODE_ENV', prevNodeEnv);
    restoreEnv('DISABLE_TURNSTILE', prevDisableTurnstile);
    server.close();
  }
}

if (process.argv[1]?.endsWith('turnstile.test.ts')) {
  runTurnstileTests().catch(err => {
    console.error('❌ Turnstile test failed:', err);
    process.exit(1);
  });
}
