import { Router, Request, Response, NextFunction } from 'express';
import { db } from '../../db/client.js';
import { sendSuccess, sendError } from '../../common/utils/response.js';
import {
  authenticate,
  AuthenticatedRequest,
  extractSessionToken,
  SESSION_COOKIE_NAME,
} from '../../common/middleware/auth.js';
import {
  hashPassword,
  verifyPassword,
  createSessionToken,
  verifySessionToken,
  revokeSessionToken,
  hashToken,
  toSafeUser,
} from './authService.js';
import { requireTurnstile } from './turnstile.js';
import { User } from '../../common/types.js';

// RFC-5322 simplified email regex: validates local@domain.tld format
const EMAIL_REGEX = /^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/;

export const authRouter = Router();

function setSessionCookie(res: Response, token: string): void {
  const isProd = process.env.NODE_ENV === 'production';
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

/**
 * POST /api/auth/register
 * Student registration with email format validation and password length checks.
 */
authRouter.post('/register', requireTurnstile('register'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email, password, fullName, educationLevel, degreeCourse, academicYear } = req.body;

    if (!email || typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
      return sendError(res, 'A valid email address is required', 400, 'INVALID_EMAIL', null, 'auth');
    }

    const normalizedEmail = email.trim().toLowerCase();

    if (!password || typeof password !== 'string' || password.length < 8) {
      return sendError(
        res,
        'Password must be at least 8 characters long',
        400,
        'WEAK_PASSWORD',
        null,
        'auth'
      );
    }

    if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2) {
      return sendError(res, 'Full name is required (minimum 2 characters)', 400, 'INVALID_NAME', null, 'auth');
    }

    const existingUser =
      (await db.refreshUserByEmailFromPostgres(normalizedEmail)) || db.getUserByEmail(normalizedEmail);
    if (existingUser) {
      return sendError(
        res,
        'An account with this email address already exists',
        409,
        'EMAIL_ALREADY_EXISTS',
        null,
        'auth'
      );
    }

    const newUserId = `usr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const newUser: User = {
      id: newUserId,
      email: normalizedEmail,
      passwordHash: hashPassword(password),
      fullName: fullName.trim(),
      role: 'student',
      educationLevel: educationLevel ? String(educationLevel).trim() : undefined,
      degreeCourse: degreeCourse ? String(degreeCourse).trim() : undefined,
      academicYear: academicYear ? String(academicYear).trim() : undefined,
      careerInterests: [],
      learningPreferences: [],
      onboardingCompleted: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    db.createUser(newUser);
    await db.flush();

    const token = createSessionToken(newUser);
    const safeUser = toSafeUser(newUser);
    setSessionCookie(res, token);

    return sendSuccess(
      res,
      {
        token,
        user: safeUser,
      },
      'auth'
    );
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/login
 * Validates credentials and generates signed session token.
 */
authRouter.post('/login', requireTurnstile('login'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return sendError(res, 'Email and password are required', 400, 'MISSING_CREDENTIALS', null, 'auth');
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const user =
      (await db.refreshUserByEmailFromPostgres(normalizedEmail)) ||
      db.getUserByEmail(normalizedEmail);

    if (!user) {
      return sendError(res, 'Invalid email or password', 401, 'INVALID_CREDENTIALS', null, 'auth');
    }

    const isPasswordValid = verifyPassword(String(password), user.passwordHash);
    if (!isPasswordValid) {
      return sendError(res, 'Invalid email or password', 401, 'INVALID_CREDENTIALS', null, 'auth');
    }

    const token = createSessionToken(user);
    const safeUser = toSafeUser(user);
    setSessionCookie(res, token);

    return sendSuccess(
      res,
      {
        token,
        user: safeUser,
      },
      'auth'
    );
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/demo-login
 * Preserves instant one-click demo access strictly for the seeded demo student account
 * without weakening Turnstile enforcement on /api/auth/login or /api/auth/register.
 */
authRouter.post('/demo-login', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    if (process.env.ENABLE_DEMO_LOGIN === 'false') {
      return sendError(res, 'Demo login is disabled in this environment', 403, 'DEMO_LOGIN_DISABLED', null, 'auth');
    }

    const demoEmail = 'student@skillup.ai';
    const user =
      (await db.refreshUserByEmailFromPostgres(demoEmail)) ||
      db.getUserByEmail(demoEmail);

    if (!user) {
      return sendError(res, 'Demo student account is not available', 404, 'DEMO_ACCOUNT_NOT_FOUND', null, 'auth');
    }

    const token = createSessionToken(user);
    const safeUser = toSafeUser(user);
    setSessionCookie(res, token);

    return sendSuccess(
      res,
      {
        token,
        user: safeUser,
      },
      'auth'
    );
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/logout
 * Terminates active session by revoking the token server-side and clearing session cookie.
 */
authRouter.post('/logout', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const token = extractSessionToken(req);
    if (token) {
      revokeSessionToken(token);
      const payload = verifySessionToken(token);
      const expiresAt = payload?.exp ?? Date.now() + 7 * 24 * 60 * 60 * 1000;
      db.revokeTokenHash(hashToken(token), expiresAt);
      await db.flush();
    }
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    return sendSuccess(res, { message: 'Logged out successfully' }, 'auth');
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/auth/me
 * Protected route: Returns current authenticated student profile.
 */
authRouter.get('/me', authenticate, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.user) {
      return sendError(res, 'Authentication required', 401, 'UNAUTHORIZED', null, 'auth');
    }

    const user = (await db.refreshUserFromPostgres(req.user.id)) || db.getUser(req.user.id);
    if (!user) {
      return sendError(res, 'Student profile not found', 404, 'USER_NOT_FOUND', null, 'auth');
    }

    return sendSuccess(res, toSafeUser(user), 'auth');
  } catch (err) {
    next(err);
  }
});

/**
 * PATCH /api/auth/profile
 * Protected route: Student can only update their own profile fields.
 */
authRouter.patch('/profile', authenticate, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.user) {
      return sendError(res, 'Authentication required', 401, 'UNAUTHORIZED', null, 'auth');
    }

    const user = db.getUser(req.user.id);
    if (!user) {
      return sendError(res, 'Student profile not found', 404, 'USER_NOT_FOUND', null, 'auth');
    }

    const {
      fullName,
      educationLevel,
      degreeCourse,
      academicYear,
      careerInterests,
      learningPreferences,
      onboardingCompleted,
    } = req.body;

    const updates: Partial<User> = {};

    if (fullName !== undefined) {
      if (typeof fullName !== 'string' || fullName.trim().length < 2) {
        return sendError(res, 'Full name must be at least 2 characters', 400, 'INVALID_NAME', null, 'auth');
      }
      updates.fullName = fullName.trim();
    }

    if (educationLevel !== undefined) {
      updates.educationLevel = typeof educationLevel === 'string' ? educationLevel.trim() : undefined;
    }

    if (degreeCourse !== undefined) {
      updates.degreeCourse = typeof degreeCourse === 'string' ? degreeCourse.trim() : undefined;
    }

    if (academicYear !== undefined) {
      updates.academicYear = typeof academicYear === 'string' ? academicYear.trim() : undefined;
    }

    if (careerInterests !== undefined) {
      if (!Array.isArray(careerInterests)) {
        return sendError(res, 'careerInterests must be an array of strings', 400, 'INVALID_CAREER_INTERESTS', null, 'auth');
      }
      updates.careerInterests = careerInterests.map(item => String(item).trim()).filter(Boolean);
    }

    if (learningPreferences !== undefined) {
      if (!Array.isArray(learningPreferences)) {
        return sendError(res, 'learningPreferences must be an array of strings', 400, 'INVALID_LEARNING_PREFERENCES', null, 'auth');
      }
      updates.learningPreferences = learningPreferences.map(item => String(item).trim()).filter(Boolean);
    }

    if (onboardingCompleted !== undefined) {
      updates.onboardingCompleted = Boolean(onboardingCompleted);
    }

    const updatedUser = db.updateUser(user.id, updates);
    if (!updatedUser) {
      return sendError(res, 'Failed to update student profile', 500, 'UPDATE_FAILED', null, 'auth');
    }
    await db.flush();

    return sendSuccess(res, toSafeUser(updatedUser), 'auth');
  } catch (err) {
    next(err);
  }
});
