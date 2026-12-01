import express, { Request, Response, NextFunction } from 'express';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';
import helmet from 'helmet';

// Load environment variables
dotenv.config();

// Database & Common Middleware
import { db } from './db/client.js';
import { errorHandler } from './common/middleware/errorHandler.js';
import { authenticate, optionalAuthenticate, requireRole } from './common/middleware/auth.js';
import {
  verifyEdgeGateway,
  authRateLimiter,
  aiRateLimiter,
  assessmentRateLimiter,
} from './common/middleware/security.js';

// Modular Monolith Routers
import { authRouter } from './modules/auth/routes.js';
import { skillsRouter } from './modules/skills/routes.js';
import { assessmentRouter } from './modules/assessment/routes.js';
import { careersRouter } from './modules/careers/routes.js';
import { skillGapRouter } from './modules/skill-gap/routes.js';
import { roadmapRouter } from './modules/roadmap/routes.js';
import { resourcesRouter } from './modules/resources/routes.js';
import { progressRouter } from './modules/progress/routes.js';
import { reassessmentRouter } from './modules/reassessment/routes.js';
import { aiRouter } from './modules/ai/routes.js';
import { dashboardRouter } from './modules/dashboard/routes.js';
import { adminRouter } from './modules/admin/routes.js';

const PORT = Number(process.env.PORT || 3000);

function isOriginAllowed(origin: string): boolean {
  if (!origin) return false;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
    return true;
  }
  const appUrl = (process.env.APP_URL || '').trim();
  if (appUrl && origin === appUrl) {
    return true;
  }
  const allowedList = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(o => o.trim())
    .filter(Boolean);
  return allowedList.includes(origin);
}

export async function createApp() {
  await db.init();

  const app = express();

  // Trust Cloudflare Pages Function / Render reverse proxy headers for accurate IP rate limiting & secure cookies
  app.set('trust proxy', 1);

  // Security headers
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  // Strict CORS allowlist
  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin || '';
    if (isOriginAllowed(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    }
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  // Strict payload size limits to protect memory and CPU
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: true, limit: '100kb' }));

  // Zero Trust Edge-to-Origin verification (blocks direct Render bypass when EDGE_SHARED_SECRET is set)
  app.use(verifyEdgeGateway);

  // Global Auth Middleware (populates req.user if valid, non-revoked session token is provided)
  app.use(optionalAuthenticate);

  // Public minimal health check (safe for Render health probe; no secrets or internal topology exposed)
  app.get('/api/health', async (_req: Request, res: Response) => {
    const dbStatus = await db.ping();
    res.json({
      status: dbStatus.connected ? 'healthy' : 'degraded',
      app: 'SkillUp AI',
      database: dbStatus.mode,
      timestamp: new Date().toISOString(),
    });
  });

  // Admin-only architectural manifest & module catalog (Zero Trust protected)
  app.get('/api/architecture/status', authenticate, requireRole('admin'), (_req: Request, res: Response) => {
    res.json({
      name: 'SkillUp AI',
      pattern: 'Modular Monolith (Express/Node.js) + Dedicated AI Service (Python/FastAPI)',
      database: db.isPostgresActive() ? 'PostgreSQL (Neon)' : 'In-Memory Store',
      rules: [
        { id: 1, text: 'Do not use AI for deterministic calculations.', status: 'enforced' },
        { id: 2, text: 'Assessment scoring must be handled by backend logic.', status: 'enforced' },
        { id: 3, text: 'Career matching must use a weighted skill-matching algorithm.', status: 'enforced' },
        { id: 4, text: 'Skill-gap calculation must be deterministic.', status: 'enforced' },
        { id: 5, text: 'AI should be used for personalization, explanations, roadmap refinement, feedback and AI-generated questions.', status: 'enforced' },
        { id: 6, text: 'Hybrid assessment system: 100% curated initial, ~70% curated + ~30% AI-generated for reassessment.', status: 'enforced' },
        { id: 7, text: 'Use PostgreSQL as the source of truth.', status: 'enforced' },
        { id: 8, text: 'Follow modular architecture.', status: 'enforced' },
        { id: 9, text: 'Do not modify unrelated modules when implementing a module.', status: 'enforced' },
        { id: 10, text: 'Keep APIs and database relationships consistent across the entire project.', status: 'enforced' },
        { id: 11, text: 'Use TypeScript for frontend and Node.js backend.', status: 'enforced' },
        { id: 12, text: 'Use proper validation, error handling and authentication.', status: 'enforced' },
        { id: 13, text: 'Never expose API keys in frontend code.', status: 'enforced' },
        { id: 14, text: 'Build the system so that it can later be integrated and tested in Antigravity.', status: 'enforced' },
      ],
      modules: [
        { name: 'auth', path: '/api/auth', status: 'ready' },
        { name: 'skills', path: '/api/skills', status: 'ready' },
        { name: 'assessment', path: '/api/assessment', status: 'ready' },
        { name: 'careers', path: '/api/careers', status: 'ready' },
        { name: 'skill-gap', path: '/api/skill-gap', status: 'ready' },
        { name: 'roadmap', path: '/api/roadmap', status: 'ready' },
        { name: 'resources', path: '/api/resources', status: 'ready' },
        { name: 'progress', path: '/api/progress', status: 'ready' },
        { name: 'reassessment', path: '/api/reassessment', status: 'ready' },
        { name: 'ai', path: '/api/ai', status: 'ready' },
        { name: 'dashboard', path: '/api/dashboard', status: 'ready' },
        { name: 'admin', path: '/api/admin', status: 'ready' },
      ],
    });
  });

  // Mount Modular Monolith Domain Routers with endpoint-specific rate limiters
  app.use('/api/auth', authRateLimiter, authRouter);
  app.use('/api/skills', skillsRouter);
  app.use('/api/assessment', assessmentRateLimiter, assessmentRouter);
  app.use('/api/careers', careersRouter);
  app.use('/api/skill-gap', skillGapRouter);
  app.use('/api/roadmap', roadmapRouter);
  app.use('/api/resources', resourcesRouter);
  app.use('/api/progress', progressRouter);
  app.use('/api/reassessment', assessmentRateLimiter, reassessmentRouter);
  app.use('/api/ai', aiRateLimiter, aiRouter);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/admin', adminRouter);

  // Global Error Handler
  app.use(errorHandler);

  return app;
}

async function startServer() {
  const app = await createApp();

  // In standalone API-only deployments (e.g., Render backend paired with Cloudflare Pages frontend),
  // set SERVE_STATIC=false to skip local SPA fallback.
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (process.env.SERVE_STATIC !== 'false') {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[SkillUp AI] Server listening on http://0.0.0.0:${PORT}`);
  });
}

const isEntrypoint = process.argv[1]?.endsWith('server.ts') || process.argv[1]?.endsWith('server.cjs');
if (isEntrypoint) {
  startServer().catch(err => {
    console.error('[SkillUp AI] Fatal startup error:', err);
    process.exit(1);
  });
}
