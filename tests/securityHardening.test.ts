/**
 * SkillUp AI - Zero Trust & Security Hardening Verification Suite
 * Tests:
 * 1. Edge-to-Origin X-Edge-Secret verification (blocks direct origin bypass when enabled).
 * 2. Admin RBAC (blocks students with 403, allows admins with 200).
 * 3. Per-user daily AI quota enforcement (blocks with 429 after quota).
 * 4. Persistent token revocation via SHA-256 hash.
 * 5. Unauthenticated /api/skills/my-profile rejection (401).
 * 6. Auth secret fail-closed check in production mode.
 * 7. Error masking in production mode.
 */

import assert from 'node:assert';
import { db } from '../server/db/client.js';
import { createSessionToken, verifySessionToken, hashToken } from '../server/modules/auth/authService.js';
import { authenticate, requireRole } from '../server/common/middleware/auth.js';
import { verifyEdgeGateway, enforceAiDailyQuota } from '../server/common/middleware/security.js';
import { errorHandler } from '../server/common/middleware/errorHandler.js';
import { AiClient } from '../server/modules/ai/aiClient.js';
import { skillsRouter } from '../server/modules/skills/routes.js';

function mockRes() {
  const headers: Record<string, string> = {};
  const res: any = {
    statusCode: 200,
    body: null as any,
    setHeader(k: string, v: string) {
      headers[k.toLowerCase()] = v;
    },
    getHeader(k: string) {
      return headers[k.toLowerCase()];
    },
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: any) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

export async function runSecurityHardeningTests() {
  console.log('\n--- Running Zero Trust & Security Hardening Tests ---');

  // 1. Verify X-Edge-Secret enforcement
  const prevEdgeSecret = process.env.EDGE_SHARED_SECRET;
  const prevReqEdge = process.env.REQUIRE_EDGE_SECRET;
  process.env.EDGE_SHARED_SECRET = 'super_secret_edge_token_123456';
  process.env.REQUIRE_EDGE_SECRET = 'true';

  let nextCalled = false;
  const resNoEdge = mockRes();
  verifyEdgeGateway({ path: '/api/auth/login', headers: {} } as any, resNoEdge, () => {
    nextCalled = true;
  });
  assert.strictEqual(nextCalled, false, 'Direct request without X-Edge-Secret must be blocked');
  assert.strictEqual(resNoEdge.statusCode, 403);
  assert.strictEqual(resNoEdge.body.error.code, 'EDGE_GATEWAY_REQUIRED');

  // /api/health remains accessible for platform health checks
  let healthAllowed = false;
  verifyEdgeGateway({ path: '/api/health', headers: {} } as any, mockRes(), () => {
    healthAllowed = true;
  });
  assert.strictEqual(healthAllowed, true, '/api/health must remain probeable');

  // Valid X-Edge-Secret passes
  let validEdgePassed = false;
  verifyEdgeGateway(
    { path: '/api/auth/login', headers: { 'x-edge-secret': 'super_secret_edge_token_123456' } } as any,
    mockRes(),
    () => {
      validEdgePassed = true;
    }
  );
  assert.strictEqual(validEdgePassed, true, 'Trusted edge gateway request must pass');
  process.env.EDGE_SHARED_SECRET = prevEdgeSecret;
  process.env.REQUIRE_EDGE_SECRET = prevReqEdge;
  console.log('✓ Security Test 1: X-Edge-Secret Zero Trust gateway enforcement verified');

  // 2. Admin RBAC verification
  const studentUser = db.createUser({
    id: `usr_sec_student_${Date.now()}`,
    email: `sec.student.${Date.now()}@skillup.ai`,
    passwordHash: 'hashed',
    fullName: 'Sec Student',
    role: 'student',
    onboardingCompleted: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  const adminUser = db.createUser({
    id: `usr_sec_admin_${Date.now()}`,
    email: `sec.admin.${Date.now()}@skillup.ai`,
    passwordHash: 'hashed',
    fullName: 'Sec Admin',
    role: 'admin',
    onboardingCompleted: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  const adminGuard = requireRole('admin');
  const resForbidden = mockRes();
  let studentAllowed = false;
  adminGuard({ user: { id: studentUser.id, email: studentUser.email, role: 'student' } } as any, resForbidden, () => {
    studentAllowed = true;
  });
  assert.strictEqual(studentAllowed, false);
  assert.strictEqual(resForbidden.statusCode, 403);
  assert.strictEqual(resForbidden.body.error.code, 'FORBIDDEN_ROLE');

  let adminAllowed = false;
  adminGuard({ user: { id: adminUser.id, email: adminUser.email, role: 'admin' } } as any, mockRes(), () => {
    adminAllowed = true;
  });
  assert.strictEqual(adminAllowed, true);
  console.log('✓ Security Test 2: Admin RBAC blocks students (403) and allows admins');

  // 3. Persistent token revocation via SHA-256 hash
  const studentToken = createSessionToken(studentUser);
  assert.ok(verifySessionToken(studentToken) !== null, 'Fresh token must verify');
  db.revokeTokenHash(hashToken(studentToken), Date.now() + 60_000);
  const resRevoked = mockRes();
  let revokedAllowed = false;
  authenticate({ headers: { authorization: `Bearer ${studentToken}` } } as any, resRevoked, () => {
    revokedAllowed = true;
  });
  assert.strictEqual(revokedAllowed, false);
  assert.strictEqual(resRevoked.statusCode, 401);
  assert.strictEqual(resRevoked.body.error.code, 'TOKEN_REVOKED');
  console.log('✓ Security Test 3: Token revocation blocks logged-out tokens');

  // 4. Per-user daily AI quota enforcement
  const prevQuota = process.env.AI_DAILY_QUOTA;
  const prevDisableRl = process.env.DISABLE_RATE_LIMIT;
  process.env.AI_DAILY_QUOTA = '2';
  process.env.DISABLE_RATE_LIMIT = 'false';

  for (let i = 0; i < 2; i++) {
    let passed = false;
    enforceAiDailyQuota({ user: { id: studentUser.id, email: studentUser.email, role: 'student' } } as any, mockRes(), () => {
      passed = true;
    });
    assert.strictEqual(passed, true, `AI call ${i + 1} within quota must pass`);
  }
  const resQuotaExceeded = mockRes();
  let thirdPassed = false;
  enforceAiDailyQuota({ user: { id: studentUser.id, email: studentUser.email, role: 'student' } } as any, resQuotaExceeded, () => {
    thirdPassed = true;
  });
  assert.strictEqual(thirdPassed, false);
  assert.strictEqual(resQuotaExceeded.statusCode, 429);
  assert.strictEqual(resQuotaExceeded.body.error.code, 'AI_DAILY_QUOTA_EXCEEDED');
  process.env.AI_DAILY_QUOTA = prevQuota;
  process.env.DISABLE_RATE_LIMIT = prevDisableRl;
  console.log('✓ Security Test 4: Per-user daily AI quota enforces 429 limit');

  // 5. Production error masking & AUTH_SECRET fail-closed check
  const prevNodeEnv = process.env.NODE_ENV;
  const prevAuthSecret = process.env.AUTH_SECRET;
  process.env.NODE_ENV = 'production';
  process.env.AUTH_SECRET = 'short';

  assert.throws(() => createSessionToken(studentUser), /AUTH_SECRET/, 'Production must reject weak/missing AUTH_SECRET');

  const resProdErr = mockRes();
  const sensitiveErr = Object.assign(new Error('SQL syntax error near password_hash'), { details: { secret: 'leak' } });
  errorHandler(sensitiveErr, { method: 'GET', url: '/api/test' } as any, resProdErr, () => {});
  assert.strictEqual(resProdErr.statusCode, 500);
  assert.strictEqual(resProdErr.body.error.details, undefined, 'Production 500 error must not expose details');
  assert.ok(!String(resProdErr.body.error.message).includes('password_hash'), 'Production 500 must mask internal error message');

  process.env.NODE_ENV = prevNodeEnv;
  process.env.AUTH_SECRET = prevAuthSecret;
  console.log('✓ Security Test 5: Production AUTH_SECRET fail-closed & error sanitization verified');

  // 6. Service-to-service X-Service-Token forwarding on AiClient
  const origFetch = globalThis.fetch;
  const prevAiToken = process.env.AI_SERVICE_TOKEN;
  let capturedServiceToken: string | undefined;
  process.env.AI_SERVICE_TOKEN = 'test_service_secret_token_abc';
  globalThis.fetch = (async (_url: any, init?: RequestInit) => {
    const hdrs = (init?.headers || {}) as Record<string, string>;
    capturedServiceToken = hdrs['X-Service-Token'] || hdrs['x-service-token'];
    return {
      ok: true,
      json: async () => ({
        personalized_summary: 'Secured AI summary',
        recommended_focus_order: ['Database'],
      }),
    } as any;
  }) as typeof fetch;

  try {
    const summary = await AiClient.generateGapSummary({
      studentName: 'Alex',
      careerTitle: 'Full Stack Developer',
      topGaps: [{ skillName: 'Database', gap: 20, priority: 'high' }],
    });
    assert.strictEqual(summary.source, 'ai_service');
    assert.strictEqual(capturedServiceToken, 'test_service_secret_token_abc');
    console.log('✓ Security Test 6: AiClient sends X-Service-Token to FastAPI');
  } finally {
    globalThis.fetch = origFetch;
    process.env.AI_SERVICE_TOKEN = prevAiToken;
  }

  // 7. Unauthenticated /api/skills/my-profile handler rejects with 401
  const myProfileLayer = (skillsRouter as any).stack.find(
    (l: any) => l.route?.path === '/my-profile'
  );
  assert.ok(myProfileLayer, '/my-profile route must exist');
  const firstMiddleware = myProfileLayer.route.stack[0].handle;
  const resMyProf = mockRes();
  let passedMyProf = false;
  firstMiddleware({ headers: {} } as any, resMyProf, () => {
    passedMyProf = true;
  });
  assert.strictEqual(passedMyProf, false);
  assert.strictEqual(resMyProf.statusCode, 401);
  console.log('✓ Security Test 7: /api/skills/my-profile enforces authentication (401)');
}

if (process.argv[1]?.endsWith('securityHardening.test.ts')) {
  runSecurityHardeningTests().catch(err => {
    console.error('❌ Security hardening test failed:', err);
    process.exit(1);
  });
}
