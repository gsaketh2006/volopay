import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { config } from '../config.js';
import { withStorageSession } from '../storage/index.js';
import type { AuthUser } from '../../shared/types.js';

export const SESSION_COOKIE_NAME = 'scopedesk_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexDigest] = parts;
  if (!salt || !hexDigest) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hexDigest, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

interface SessionPayload {
  uid: string;
  exp: number;
}

function signPayload(encodedPayload: string): string {
  if (!config.sessionSecret) {
    throw new Error('SESSION_SECRET is not configured.');
  }
  return crypto
    .createHmac('sha256', config.sessionSecret)
    .update(encodedPayload)
    .digest('base64url');
}

export function createSessionToken(userId: string): string {
  const payload: SessionPayload = {
    uid: userId,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = signPayload(encoded);
  return `${encoded}.${signature}`;
}

export function verifySessionToken(token: string | undefined): SessionPayload | null {
  if (!token || !config.sessionSecret) return null;
  const dotIndex = token.indexOf('.');
  if (dotIndex <= 0) return null;
  const encoded = token.slice(0, dotIndex);
  const signature = token.slice(dotIndex + 1);
  if (!encoded || !signature) return null;

  const expectedSig = signPayload(encoded);
  const sigBuf = Buffer.from(signature, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.uid || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function authenticateUser(email: string, password: string): Promise<AuthUser | null> {
  const normalizedEmail = email.trim().toLowerCase();
  return withStorageSession((session) => {
    const row = session.getUsers().find((u) => u.email === normalizedEmail);
    if (!row) return null;
    if (!verifyPassword(password, row.password_hash)) return null;
    return {
      id: row.user_id,
      email: row.email,
      name: row.name,
      workspace_name: config.demoWorkspaceName,
    };
  });
}

export async function getUserById(userId: string): Promise<AuthUser | null> {
  return withStorageSession((session) => {
    const row = session.getUsers().find((u) => u.user_id === userId);
    if (!row) return null;
    return {
      id: row.user_id,
      email: row.email,
      name: row.name,
      workspace_name: config.demoWorkspaceName,
    };
  });
}

export async function getWorkspaceOwner(): Promise<AuthUser> {
  return withStorageSession((session) => {
    const users = session.getUsers();
    const owner = users.find((u) => u.email === config.demoUserEmail) ?? users[0];
    if (!owner) {
      throw new Error('Workspace user is not initialized in storage.');
    }
    return {
      id: owner.user_id,
      email: owner.email,
      name: owner.name,
      workspace_name: config.demoWorkspaceName,
    };
  });
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = verifySessionToken(token);
  if (!session) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  try {
    const user = await getUserById(session.uid);
    if (!user) {
      res.status(401).json({ error: 'Invalid session' });
      return;
    }
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

function shouldUseSecureCookies(): boolean {
  return (
    config.isProduction &&
    (process.env.VERCEL === '1' || config.appBaseUrl.startsWith('https://'))
  );
}

export function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: shouldUseSecureCookies(),
    maxAge: SESSION_TTL_MS,
    path: '/',
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: shouldUseSecureCookies(),
    path: '/',
  });
}

export function verifyMcpCredential(req: Request): boolean {
  if (!config.mcpAccessToken) return false;

  const authHeader = req.header('authorization')?.trim() ?? '';
  const customToken =
    req.header('x-scopedesk-token')?.trim() ||
    req.header('x-api-key')?.trim() ||
    '';
  const queryToken =
    (typeof req.query?.token === 'string' ? req.query.token.trim() : '') ||
    (typeof req.query?.access_token === 'string' ? req.query.access_token.trim() : '');
  const pathMatch = req.path.match(/^\/t\/([^/]+)\/?$/);
  const pathToken = pathMatch?.[1] ? decodeURIComponent(pathMatch[1]).trim() : '';

  let provided = customToken || queryToken || pathToken;
  if (!provided && authHeader.toLowerCase().startsWith('bearer ')) {
    provided = authHeader.slice(7).trim();
  }

  if (!provided) return false;
  const expectedBuf = Buffer.from(config.mcpAccessToken, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}
