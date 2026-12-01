import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

export interface SecurityApiRequest {
  method?: string;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
  ip?: string;
  socket?: { remoteAddress?: string };
}

export interface SecurityApiResponse {
  statusCode: number;
  setHeader(name: string, value: string): unknown;
  end(chunk?: string): unknown;
  status?: (code: number) => SecurityApiResponse;
  json?: (data: unknown) => unknown;
}

export interface VerifiedFirebaseUser {
  uid: string;
  email?: string;
  emailVerified: boolean;
}

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

const MAX_BODY_BYTES = 512 * 1024; // 512 KB strict AI payload cap
const DEFAULT_RATE_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
const DEFAULT_RATE_MAX_REQUESTS = 35; // 35 AI calls per 5 min per UID/IP
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

let cachedProjectId: string | null | undefined;
let cachedCerts: Record<string, string> | null = null;
let cachedCertsExpiryMs = 0;

// Sliding-window timestamps per caller key
const rateBuckets = new Map<string, number[]>();
let lastPruneMs = Date.now();

function sendSecurityJson(res: SecurityApiResponse, status: number, payload: unknown): void {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    const chained = res.status(status);
    if (typeof chained?.json === 'function') {
      chained.json(payload);
      return;
    }
    res.json(payload);
    return;
  }
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function getHeader(req: SecurityApiRequest, name: string): string {
  const headers = req.headers;
  if (!headers) return '';
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) {
      if (Array.isArray(v)) return v[0] || '';
      return typeof v === 'string' ? v : '';
    }
  }
  return '';
}

function getClientIp(req: SecurityApiRequest): string {
  const xff = getHeader(req, 'x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

/**
 * Resolves the Firebase Project ID from environment variables first,
 * falling back to firebase-applet-config.json so zero-IAM ID token
 * verification works out of the box in both AI Studio and deployed environments.
 */
export function resolveFirebaseProjectId(): string | null {
  if (cachedProjectId !== undefined) return cachedProjectId;

  const fromEnv = (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    ''
  )
    .trim()
    .replace(/^["']|["']$/g, '');
  if (fromEnv && !/remixed-project-id/i.test(fromEnv)) {
    cachedProjectId = fromEnv;
    return cachedProjectId;
  }

  try {
    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const candidates = [
      path.resolve(process.cwd(), 'firebase-applet-config.json'),
      path.resolve(currentDir, '../../firebase-applet-config.json'),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        const raw = fs.readFileSync(candidate, 'utf8');
        const parsed = JSON.parse(raw) as { projectId?: string };
        const id = typeof parsed.projectId === 'string' ? parsed.projectId.trim() : '';
        if (id && !/remixed-project-id/i.test(id)) {
          cachedProjectId = id;
          return cachedProjectId;
        }
      }
    }
  } catch {
    // Ignore file read errors
  }

  cachedProjectId = null;
  return null;
}

function base64UrlDecodeToBuffer(segment: string): Buffer {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(padLen), 'base64');
}

async function fetchGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && now < cachedCertsExpiryMs) {
    return cachedCerts;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const resp = await fetch(GOOGLE_CERTS_URL, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!resp.ok) {
      if (cachedCerts) return cachedCerts;
      throw new Error('Could not fetch Firebase Auth public verification keys.');
    }
    const json = (await resp.json()) as Record<string, string>;
    const cc = resp.headers.get('cache-control') || '';
    const maxAgeMatch = cc.match(/max-age=(\d+)/i);
    const maxAgeSec = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) : 3600;
    cachedCerts = json;
    cachedCertsExpiryMs = Date.now() + maxAgeSec * 1000;
    return json;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Cryptographically verifies a Firebase Auth ID token (RS256) against Google's
 * official Firebase Secure Token public X.509 certificates without requiring
 * IAM roles or service account keys.
 */
export async function verifyFirebaseIdToken(
  token: string,
  expectedProjectId: string
): Promise<VerifiedFirebaseUser> {
  const trimmed = token.trim();
  if (!trimmed) {
    throw new Error('Missing Firebase authentication token.');
  }
  if (/^ya29\./i.test(trimmed)) {
    throw new Error('OAuth access tokens are not accepted on AI routes. Use a Firebase ID token.');
  }

  const parts = trimmed.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed Firebase authentication token.');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  let header: { alg?: string; kid?: string };
  let payload: {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    email_verified?: boolean;
  };

  try {
    header = JSON.parse(base64UrlDecodeToBuffer(headerB64).toString('utf8'));
    payload = JSON.parse(base64UrlDecodeToBuffer(payloadB64).toString('utf8'));
  } catch {
    throw new Error('Invalid Firebase token encoding.');
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    throw new Error('Unsupported Firebase token signing algorithm.');
  }

  let certs = await fetchGooglePublicCerts(false);
  let certPem = certs[header.kid];
  if (!certPem) {
    certs = await fetchGooglePublicCerts(true);
    certPem = certs[header.kid];
  }
  if (!certPem) {
    throw new Error('Unrecognized Firebase signing key. Please sign in again.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signatureBuf = base64UrlDecodeToBuffer(signatureB64);
  const validSignature = verifier.verify(certPem, signatureBuf);
  if (!validSignature) {
    throw new Error('Firebase token signature verification failed.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${expectedProjectId}`;

  if (payload.aud !== expectedProjectId) {
    throw new Error('Firebase token project audience mismatch.');
  }
  if (payload.iss !== expectedIssuer) {
    throw new Error('Firebase token issuer mismatch.');
  }
  if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) {
    throw new Error('Firebase token missing valid subject.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 30) {
    throw new Error('Firebase authentication token expired.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Firebase token issued-at timestamp invalid.');
  }
  if (typeof payload.auth_time === 'number' && payload.auth_time > nowSec + 300) {
    throw new Error('Firebase token auth_time invalid.');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
    emailVerified: payload.email_verified === true,
  };
}

function hasForbiddenKeys(value: unknown, depth = 0): boolean {
  if (depth > 14 || value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) {
    return value.some((item) => hasForbiddenKeys(item, depth + 1));
  }
  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(key)) return true;
    if (hasForbiddenKeys((value as Record<string, unknown>)[key], depth + 1)) {
      return true;
    }
  }
  return false;
}

function checkRateLimit(callerKey: string): { allowed: boolean; retryAfterSec: number } {
  const windowMs = Math.max(
    10_000,
    Number(process.env.AI_RATE_LIMIT_WINDOW_MS) || DEFAULT_RATE_WINDOW_MS
  );
  const maxRequests = Math.max(
    5,
    Number(process.env.AI_RATE_LIMIT_MAX) || DEFAULT_RATE_MAX_REQUESTS
  );
  const now = Date.now();
  const cutoff = now - windowMs;

  // Periodic pruning to prevent unbounded memory growth
  if (now - lastPruneMs > 60_000) {
    lastPruneMs = now;
    for (const [k, stamps] of rateBuckets.entries()) {
      const fresh = stamps.filter((t) => t > cutoff);
      if (fresh.length === 0) {
        rateBuckets.delete(k);
      } else {
        rateBuckets.set(k, fresh);
      }
    }
  }

  const existing = (rateBuckets.get(callerKey) || []).filter((t) => t > cutoff);
  if (existing.length >= maxRequests) {
    const oldestMs = existing[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldestMs + windowMs - now) / 1000));
    rateBuckets.set(callerKey, existing);
    return { allowed: false, retryAfterSec };
  }

  existing.push(now);
  rateBuckets.set(callerKey, existing);
  return { allowed: true, retryAfterSec: 0 };
}

/**
 * Unified security guard for all `/api/ai/*` endpoints (both Express & Vercel):
 * 1. Enforces POST method
 * 2. Verifies Firebase Auth ID token (`Authorization: Bearer <firebaseIdToken>`)
 * 3. Enforces per-UID / per-IP sliding-window rate limit
 * 4. Enforces payload size limit (512KB) & rejects malformed/polluted JSON
 */
export async function guardAiRequest(
  req: SecurityApiRequest,
  res: SecurityApiResponse
): Promise<{ ok: true; user: VerifiedFirebaseUser | null } | { ok: false }> {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendSecurityJson(res, 405, { error: 'Method not allowed. Use POST.' });
    return { ok: false };
  }

  // Validate content-length header early if present
  const contentLengthHeader = Number(getHeader(req, 'content-length'));
  if (Number.isFinite(contentLengthHeader) && contentLengthHeader > MAX_BODY_BYTES) {
    sendSecurityJson(res, 413, {
      error: 'Request payload is too large for an AI call. Please narrow your input and retry.',
    });
    return { ok: false };
  }

  // Validate body size & shape
  if (req.body !== undefined) {
    try {
      const serialized =
        typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
      if (Buffer.byteLength(serialized, 'utf8') > MAX_BODY_BYTES) {
        sendSecurityJson(res, 413, {
          error: 'Request payload exceeds the 512 KB limit.',
        });
        return { ok: false };
      }
      const parsed = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        sendSecurityJson(res, 400, { error: 'Expected a valid JSON object payload.' });
        return { ok: false };
      }
      if (hasForbiddenKeys(parsed)) {
        sendSecurityJson(res, 400, { error: 'Request contains disallowed property keys.' });
        return { ok: false };
      }
    } catch {
      sendSecurityJson(res, 400, { error: 'Malformed JSON request body.' });
      return { ok: false };
    }
  }

  // Firebase ID Token verification
  const authDisabledExplicitly = process.env.FIREBASE_AUTH_REQUIRED === 'false';
  const projectId = resolveFirebaseProjectId();
  let verifiedUser: VerifiedFirebaseUser | null = null;

  if (!authDisabledExplicitly) {
    if (!projectId) {
      sendSecurityJson(res, 500, {
        error:
          'Firebase project configuration is missing on the server. Set FIREBASE_PROJECT_ID to verify user sessions.',
      });
      return { ok: false };
    }

    const authHeader = getHeader(req, 'authorization');
    const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!bearerMatch?.[1]) {
      sendSecurityJson(res, 401, {
        error: 'Sign in to Helios to use AI features.',
        code: 'AUTH_REQUIRED',
      });
      return { ok: false };
    }

    try {
      verifiedUser = await verifyFirebaseIdToken(bearerMatch[1], projectId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid session token.';
      const expired = /expired/i.test(msg);
      sendSecurityJson(res, 401, {
        error: expired
          ? 'Your Helios session token expired. Refreshing automatically...'
          : 'Could not verify your Helios session. Please sign in again.',
        code: expired ? 'AUTH_TOKEN_EXPIRED' : 'AUTH_INVALID',
      });
      return { ok: false };
    }
  }

  // Per-UID (or IP fallback) sliding-window rate limit
  const callerKey = verifiedUser ? `uid:${verifiedUser.uid}` : `ip:${getClientIp(req)}`;
  const rate = checkRateLimit(callerKey);
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSec));
    sendSecurityJson(res, 429, {
      error: `Too many AI requests in a short window. Please wait ${rate.retryAfterSec}s and try again.`,
      code: 'RATE_LIMITED',
    });
    return { ok: false };
  }

  // Never allow downstream handlers to accidentally read caller's Authorization header
  if (req.headers) {
    delete req.headers.authorization;
    delete req.headers.Authorization;
  }

  return { ok: true, user: verifiedUser };
}
