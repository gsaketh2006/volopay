import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config();

const isProduction = process.env.NODE_ENV === 'production';

function getEnv(name: string, fallback?: string): string {
  const value = process.env[name]?.trim();
  if (value) return value;
  if (fallback !== undefined) return fallback;
  throw new Error(`Missing required environment variable: ${name}`);
}

export function extractSpreadsheetId(urlOrId: string): string {
  const trimmed = urlOrId.trim();
  if (!trimmed) return '';
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match?.[1]) return match[1];
  return trimmed;
}

export function getDataDir(): string {
  const configured = process.env.DATA_DIR?.trim() || './data';
  const resolved = path.resolve(process.cwd(), configured);
  if (process.env.VERCEL === '1') {
    const tmpRoot = path.resolve(os.tmpdir());
    if (!resolved.startsWith(tmpRoot + path.sep) && resolved !== tmpRoot) {
      return path.join(tmpRoot, 'scopedesk-data');
    }
  }
  return resolved;
}

export interface ServiceAccountCredentials {
  clientEmail: string;
  privateKey: string;
  tokenUri: string;
}

function stripWrappingQuotes(value: string): string {
  if (
    (value.startsWith("'") && value.endsWith("'")) ||
    (value.startsWith('"') && value.endsWith('"'))
  ) {
    return value.slice(1, -1).trim();
  }
  return value;
}

function parseServiceAccountJson(rawInput: string): {
  client_email?: string;
  private_key?: string;
  token_uri?: string;
} {
  let candidate = stripWrappingQuotes(rawInput.trim());

  // Support base64-encoded service account JSON (common when pasting into hosting UIs)
  if (candidate && !candidate.startsWith('{')) {
    try {
      const decoded = Buffer.from(candidate, 'base64').toString('utf8').trim();
      if (decoded.startsWith('{')) {
        candidate = decoded;
      }
    } catch {
      // Fall through to JSON.parse for a clearer validation error
    }
  }

  try {
    const parsed = JSON.parse(candidate);
    if (typeof parsed === 'string') {
      return JSON.parse(parsed);
    }
    return parsed;
  } catch {
    // Handle pasted JSON where \n inside private_key became literal newlines
    try {
      const normalized = candidate.replace(/\r?\n/g, '\\n');
      return JSON.parse(normalized);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Invalid JSON';
      throw new Error(
        `GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON (${reason}). Paste the single-line or raw JSON contents of your Google Service Account key file without extra outer quotes.`
      );
    }
  }
}

export function getGoogleCredentials(): ServiceAccountCredentials | null {
  let rawJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim() || '';

  const clientEmail = stripWrappingQuotes(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() || '');
  const privateKey = stripWrappingQuotes(process.env.GOOGLE_PRIVATE_KEY?.trim() || '');
  if (!rawJson && clientEmail && privateKey) {
    return {
      clientEmail,
      privateKey: privateKey.replace(/\\n/g, '\n'),
      tokenUri:
        process.env.GOOGLE_OAUTH_TOKEN_URL?.trim() ||
        'https://oauth2.googleapis.com/token',
    };
  }

  if (!rawJson) {
    const keyFilePath = process.env.GOOGLE_SERVICE_ACCOUNT_PATH?.trim();
    if (keyFilePath) {
      const resolved = path.resolve(process.cwd(), keyFilePath);
      if (fs.existsSync(resolved)) {
        rawJson = fs.readFileSync(resolved, 'utf8').trim();
      } else if (process.env.STORAGE_DRIVER?.trim().toLowerCase() === 'google_sheets') {
        throw new Error(
          process.env.VERCEL === '1'
            ? 'GOOGLE_SERVICE_ACCOUNT_JSON must be set in Vercel Environment Variables (GOOGLE_SERVICE_ACCOUNT_PATH files are not deployed to Vercel).'
            : `Google Service Account key file not found at ${resolved}. Save your Google Cloud JSON key there or set GOOGLE_SERVICE_ACCOUNT_JSON.`
        );
      }
    }
  }

  if (rawJson) {
    const parsed = parseServiceAccountJson(rawJson);
    if (!parsed.client_email || !parsed.private_key) {
      throw new Error('Google Service Account JSON must contain client_email and private_key.');
    }
    return {
      clientEmail: parsed.client_email,
      privateKey: parsed.private_key.replace(/\\n/g, '\n'),
      tokenUri:
        process.env.GOOGLE_OAUTH_TOKEN_URL?.trim() ||
        parsed.token_uri ||
        'https://oauth2.googleapis.com/token',
    };
  }

  return null;
}

const DEFAULT_GOOGLE_SHEET_URL =
  'https://docs.google.com/spreadsheets/d/10RoDA9no3hj2Naf0WajN7yIvbl1DoD8Beg3XiZewrNQ/edit?usp=sharing';

export function getGoogleSpreadsheetId(): string {
  const raw =
    process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim() ||
    process.env.GOOGLE_SHEETS_URL?.trim() ||
    DEFAULT_GOOGLE_SHEET_URL;
  return extractSpreadsheetId(raw);
}

export function getStorageDriver(): 'google_sheets' | 'excel' {
  const explicit = process.env.STORAGE_DRIVER?.trim().toLowerCase();
  if (explicit === 'excel') return 'excel';
  if (explicit === 'google_sheets') return 'google_sheets';
  if (process.env.VERCEL === '1') {
    if (!getGoogleCredentials()) {
      throw new Error(
        'GOOGLE_SERVICE_ACCOUNT_JSON must be set in Vercel Environment Variables to connect to Google Sheets.'
      );
    }
    return 'google_sheets';
  }
  return getGoogleCredentials() ? 'google_sheets' : 'excel';
}

function resolveDefaultAppBaseUrl(port: number): string {
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim()) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`;
  }
  if (process.env.VERCEL_URL?.trim()) {
    return `https://${process.env.VERCEL_URL.trim()}`;
  }
  return `http://localhost:${port}`;
}

function resolveAppBaseUrl(port: number): string {
  const configured = process.env.APP_BASE_URL?.trim().replace(/\/+$/, '');
  if (configured) {
    // Ignore accidental localhost APP_BASE_URL copied from local .env when running on Vercel
    if (process.env.VERCEL === '1' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(configured)) {
      return resolveDefaultAppBaseUrl(port);
    }
    return configured;
  }
  return resolveDefaultAppBaseUrl(port);
}

export function getMissingProductionEnvVars(): string[] {
  if (!isProduction) return [];
  const missing: string[] = [];
  if (!process.env.SESSION_SECRET?.trim()) missing.push('SESSION_SECRET');
  if (!process.env.MCP_ACCESS_TOKEN?.trim()) missing.push('MCP_ACCESS_TOKEN');
  return missing;
}

const resolvedPort = Number.parseInt(process.env.PORT ?? '3000', 10) || 3000;

export const config = {
  port: resolvedPort,
  nodeEnv: process.env.NODE_ENV ?? 'development',
  isProduction,
  appBaseUrl: resolveAppBaseUrl(resolvedPort),
  sessionSecret: isProduction
    ? getEnv('SESSION_SECRET', '')
    : getEnv('SESSION_SECRET', 'dev-only-insecure-session-secret-change-me'),
  mcpAccessToken: isProduction
    ? getEnv('MCP_ACCESS_TOKEN', '')
    : getEnv('MCP_ACCESS_TOKEN', 'scopedesk-dev-mcp-token'),
  demoUserEmail: getEnv('DEMO_USER_EMAIL', 'reviewer@scopedesk.demo').toLowerCase(),
  demoUserPassword: getEnv('DEMO_USER_PASSWORD', 'ScopeDesk-Reviewer-2026!'),
  demoUserName: getEnv('DEMO_USER_NAME', 'Demo Reviewer'),
  demoWorkspaceName: getEnv('DEMO_WORKSPACE_NAME', 'Northstar Consulting Studio'),
  googleSheetsApiBaseUrl:
    process.env.GOOGLE_SHEETS_API_BASE_URL?.trim().replace(/\/+$/, '') ||
    'https://sheets.googleapis.com/v4',
};
