import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };
import type { UserRole } from '../shared/types.ts';
import { getCompanyContext } from './tenant-context.ts';

if (!getApps().length && firebaseConfig.projectId) {
  initializeApp({
    projectId: firebaseConfig.projectId,
  });
}

const ADMIN_AUTH = getApps().length ? getAuth() : null;

const configuredJwtSecret = process.env.JWT_SECRET?.trim() ?? '';
if ((process.env.NODE_ENV === 'production' || process.env.RAILWAY_ENVIRONMENT) && configuredJwtSecret.length < 16) {
  throw new Error('JWT_SECRET wajib diatur (minimal 16 karakter) pada lingkungan produksi.');
}
const RUNTIME_JWT_SECRET =
  configuredJwtSecret.length >= 16
    ? configuredJwtSecret
    : crypto.randomBytes(32).toString('hex');

export interface JwtPayload {
  sub: number;
  uid: string;
  email: string;
  role: UserRole;
  /** Company workspace id; legacy sessions without this claim belong to Tangcity Mall. */
  companyId?: number;
  exp: number;
  iat: number;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(input: string): Buffer {
  const padded = input.replaceAll('-', '+').replaceAll('_', '/');
  const mod = padded.length % 4;
  const normalized = mod === 0 ? padded : padded + '='.repeat(4 - mod);
  return Buffer.from(normalized, 'base64');
}

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, 10);
}

export function verifyPassword(password: string, hash: string): boolean {
  return bcrypt.compareSync(password, hash);
}

export function signJwt(
  claims: Omit<JwtPayload, 'iat' | 'exp'>,
  ttlSeconds = 60 * 60 * 12,
): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: JwtPayload = {
    ...claims,
    companyId: claims.companyId ?? 1,
    iat: now,
    exp: now + ttlSeconds,
  };
  const headerPart = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadPart = base64UrlEncode(JSON.stringify(payload));
  const data = `${headerPart}.${payloadPart}`;
  const sig = crypto
    .createHmac('sha256', RUNTIME_JWT_SECRET)
    .update(data)
    .digest();
  return `${data}.${base64UrlEncode(sig)}`;
}

export function verifyJwt(token: string): JwtPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerPart, payloadPart, sigPart] = parts;
  const data = `${headerPart}.${payloadPart}`;
  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', RUNTIME_JWT_SECRET).update(data).digest(),
  );
  const sigBuf = Buffer.from(sigPart);
  const expectedBuf = Buffer.from(expectedSig);
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return null;
  }
  try {
    const decoded = JSON.parse(base64UrlDecode(payloadPart).toString('utf8')) as JwtPayload;
    if (!decoded.exp || decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function signAssetPath(
  kind: 'photo' | 'attachment',
  filename: string,
  ownerEmployeeId: number,
  ttlSeconds = 60 * 30,
  companyId = getCompanyContext(),
): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const message = `${kind}:${companyId}:${filename}:${ownerEmployeeId}:${exp}`;
  const sig = crypto
    .createHmac('sha256', RUNTIME_JWT_SECRET)
    .update(message)
    .digest('hex');
  const route = kind === 'photo' ? '/api/photos' : '/api/attachments';
  return `${route}/${encodeURIComponent(filename)}?owner=${ownerEmployeeId}&company=${companyId}&exp=${exp}&sig=${sig}`;
}

export function verifyAssetSignature(
  kind: 'photo' | 'attachment',
  filename: string,
  ownerEmployeeId: number,
  exp: number,
  sig: string,
  companyId = 1,
): boolean {
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
    return false;
  }
  const message = `${kind}:${companyId}:${filename}:${ownerEmployeeId}:${exp}`;
  const expected = crypto
    .createHmac('sha256', RUNTIME_JWT_SECRET)
    .update(message)
    .digest('hex');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expected);
  if (sigBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(sigBuf, expectedBuf);
}

export async function verifyFirebaseIdToken(idToken: string) {
  if (!ADMIN_AUTH) {
    throw new Error('Firebase Auth belum terkonfigurasi.');
  }
  return ADMIN_AUTH.verifyIdToken(idToken);
}

const loginAttempts = new Map<string, number[]>();
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 12;

export function checkLoginRateLimit(key: string): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const recent = (loginAttempts.get(key) ?? []).filter((ts) => ts > windowStart);
  if (recent.length >= RATE_LIMIT_MAX_ATTEMPTS) {
    const oldest = recent[0] ?? now;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000),
    );
    loginAttempts.set(key, recent);
    return { allowed: false, retryAfterSeconds };
  }
  recent.push(now);
  loginAttempts.set(key, recent);
  return { allowed: true, retryAfterSeconds: 0 };
}

export function resetLoginRateLimit(key: string): void {
  loginAttempts.delete(key);
}
