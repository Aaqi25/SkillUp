/**
 * SkillUp AI - Authentication & Cryptography Service (Module 1)
 * Uses native Node.js crypto (PBKDF2 with salt) for secure password hashing and verification.
 * Signs and verifies self-contained signed session tokens without exposing credentials or external keys.
 */

import crypto from 'node:crypto';
import { User, SafeUser } from '../../common/types.js';

const ITERATIONS = 100000;
const KEYLEN = 64;
const DIGEST = 'sha512';
const DEV_FALLBACK_SECRET = 'skillup_dev_only_secret_key_change_in_production_v1';

/**
 * Resolves the HMAC signing secret.
 * In production, fails closed if AUTH_SECRET is missing or shorter than 32 characters.
 */
function getTokenSecret(): string {
  const secret = process.env.AUTH_SECRET?.trim();
  if (process.env.NODE_ENV === 'production') {
    if (!secret || secret.length < 32) {
      throw new Error('AUTH_SECRET must be set to at least 32 characters in production.');
    }
    return secret;
  }
  return secret || DEV_FALLBACK_SECRET;
}

/**
 * In-memory token hash revocation set for standalone/unit-test logout invalidation.
 * Production logout also persists the SHA-256 hash to PostgreSQL via db.revokeTokenHash().
 */
const revokedTokenHashes = new Set<string>();

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * Revoke a session token (called on logout). The token will be rejected by verifySessionToken.
 */
export function revokeSessionToken(token: string): void {
  revokedTokenHashes.add(hashToken(token));
}

/**
 * Hash password securely with PBKDF2 and a random 16-byte cryptographically secure salt.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, ITERATIONS, KEYLEN, DIGEST).toString('hex');
  return `${salt}:${hash}`;
}

/**
 * Verify plaintext password against stored salt:hash string using constant-time comparison.
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) {
    return false;
  }
  const [salt, originalHash] = storedHash.split(':');
  if (!salt || !originalHash) return false;

  const computedHash = crypto.pbkdf2Sync(password, salt, ITERATIONS, KEYLEN, DIGEST).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(computedHash, 'hex'), Buffer.from(originalHash, 'hex'));
}

export interface SessionPayload {
  userId: string;
  email: string;
  role: string;
  exp: number;
}

/**
 * Generate a cryptographically signed HMAC token for the user session.
 */
export function createSessionToken(user: User): string {
  const payload: SessionPayload = {
    userId: user.id,
    email: user.email,
    role: user.role,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000, // 7 days
  };

  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto.createHmac('sha256', getTokenSecret()).update(payloadB64).digest('base64url');
  return `${payloadB64}.${signature}`;
}

/**
 * Verify a signed session token and return the payload if valid, unexpired, and not revoked.
 */
export function verifySessionToken(token: string): SessionPayload | null {
  if (!token || !token.includes('.')) return null;

  if (revokedTokenHashes.has(hashToken(token))) return null;

  const [payloadB64, signature] = token.split('.');
  if (!payloadB64 || !signature) return null;

  let expectedSignature: string;
  try {
    expectedSignature = crypto.createHmac('sha256', getTokenSecret()).update(payloadB64).digest('base64url');
  } catch {
    return null;
  }

  try {
    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expectedSignature);
    if (sigBuf.length !== expBuf.length) return null;
    const isValid = crypto.timingSafeEqual(sigBuf, expBuf);
    if (!isValid) return null;

    const payload: SessionPayload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (Date.now() > payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

/**
 * Strips passwordHash and returns safe user profile for API responses and client consumption.
 */
export function toSafeUser(user: User): SafeUser {
  const { passwordHash: _, ...safe } = user;
  return safe;
}
