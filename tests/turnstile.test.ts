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
 * 10. Demo login endpoint preserves instant demo sign-in and respects ENABLE_DEMO_LOGIN=false.
 */

import assert from 'node:assert';
import http from 'node:http';
import express from 'express';
import { authRouter } from '../server/modules/auth/routes.js';
import { errorHandler } from '../server/common/middleware/errorHandler.js';
import { db } from '../server/db/client.js';

export async function runTurnstileTests(): Promise<void> {
  console.log('\n--- Running Cloudflare Turnstile Security Tests ---');

  const prevSecret = process.env.TURNSTILE_SECRET;
  const prevHostname = process.env.TURNSTILE_EXPECTED_HOSTNAME;
  const prevNodeEnv = process.env.NODE_ENV;
  const prevDemoFlag = process.env.ENABLE_DEMO_LOGIN;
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

    // 10. Demo login endpoint preserves instant demo sign-in
    process.env.NODE_ENV = 'test';
    const demoOk = await origFetch(`${baseUrl}/api/auth/demo-login`, { method: 'POST' });
    assert.strictEqual(demoOk.status, 200);
    assert.strictEqual(((await demoOk.json()) as any).data?.user?.email, 'student@skillup.ai');

    process.env.ENABLE_DEMO_LOGIN = 'false';
    const demoDisabled = await origFetch(`${baseUrl}/api/auth/demo-login`, { method: 'POST' });
    assert.strictEqual(demoDisabled.status, 403);
    console.log('✓ Turnstile Test 10 Passed: Instant demo login preserved & controllable via ENABLE_DEMO_LOGIN');
  } finally {
    globalThis.fetch = origFetch;
    restoreEnv('TURNSTILE_SECRET', prevSecret);
    restoreEnv('TURNSTILE_EXPECTED_HOSTNAME', prevHostname);
    restoreEnv('NODE_ENV', prevNodeEnv);
    restoreEnv('ENABLE_DEMO_LOGIN', prevDemoFlag);
    server.close();
  }
}

if (process.argv[1]?.endsWith('turnstile.test.ts')) {
  runTurnstileTests().catch(err => {
    console.error('❌ Turnstile test failed:', err);
    process.exit(1);
  });
}
