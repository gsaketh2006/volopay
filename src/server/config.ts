import fs from 'node:fs';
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
  return path.resolve(process.cwd(), configured);
}

export interface ServiceAccountCredentials {
  clientEmail: string;
  privateKey: string;
  tokenUri: string;
}

export function getGoogleCredentials(): ServiceAccountCredentials | null {
  let rawJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim() || '';

  const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  const privateKey = process.env.GOOGLE_PRIVATE_KEY?.trim();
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
          `Google Service Account key file not found at ${resolved}. Save your Google Cloud JSON key there or set GOOGLE_SERVICE_ACCOUNT_JSON.`
        );
      }
    }
  }

  if (rawJson) {
    const parsed = JSON.parse(rawJson) as {
      client_email?: string;
      private_key?: string;
      token_uri?: string;
    };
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

const resolvedPort = Number.parseInt(process.env.PORT ?? '3000', 10) || 3000;

export const config = {
  port: resolvedPort,
  nodeEnv: process.env.NODE_ENV ?? 'development',
  isProduction,
  appBaseUrl: getEnv('APP_BASE_URL', resolveDefaultAppBaseUrl(resolvedPort)).replace(/\/+$/, ''),
  sessionSecret: isProduction
    ? getEnv('SESSION_SECRET')
    : getEnv('SESSION_SECRET', 'dev-only-insecure-session-secret-change-me'),
  mcpAccessToken: isProduction
    ? getEnv('MCP_ACCESS_TOKEN')
    : getEnv('MCP_ACCESS_TOKEN', 'scopedesk-dev-mcp-token'),
  demoUserEmail: getEnv('DEMO_USER_EMAIL', 'reviewer@scopedesk.demo').toLowerCase(),
  demoUserPassword: getEnv('DEMO_USER_PASSWORD', 'ScopeDesk-Reviewer-2026!'),
  demoUserName: getEnv('DEMO_USER_NAME', 'Demo Reviewer'),
  demoWorkspaceName: getEnv('DEMO_WORKSPACE_NAME', 'Northstar Consulting Studio'),
  googleSheetsApiBaseUrl:
    process.env.GOOGLE_SHEETS_API_BASE_URL?.trim().replace(/\/+$/, '') ||
    'https://sheets.googleapis.com/v4',
};
