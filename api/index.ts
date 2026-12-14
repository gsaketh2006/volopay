import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from '../src/server/app.js';
import { getMissingProductionEnvVars } from '../src/server/config.js';
import { initializeDatabase } from '../src/server/storage/init.js';

const app = createApp();
let initPromise: Promise<void> | null = null;

function ensureInitialized(): Promise<void> {
  const missingEnv = getMissingProductionEnvVars();
  if (missingEnv.length > 0) {
    return Promise.reject(
      new Error(
        `Missing required Vercel Environment Variable(s): ${missingEnv.join(', ')}. Add them in Vercel Project Settings -> Environment Variables and redeploy.`
      )
    );
  }

  if (!initPromise) {
    initPromise = initializeDatabase()
      .then(() => undefined)
      .catch((err) => {
        initPromise = null;
        throw err;
      });
  }
  return initPromise;
}

function restoreRewrittenUrl(req: IncomingMessage): void {
  if (!req.url) return;
  const parsed = new URL(req.url, 'http://localhost');
  const originalPath = parsed.searchParams.get('__path');
  if (!originalPath) return;
  parsed.searchParams.delete('__path');
  const qs = parsed.searchParams.toString();
  req.url = qs ? `${originalPath}?${qs}` : originalPath;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  restoreRewrittenUrl(req);

  const pathname = req.url ? new URL(req.url, 'http://localhost').pathname : '/';
  if (pathname !== '/health' && !pathname.startsWith('/.well-known/')) {
    try {
      await ensureInitialized();
    } catch (err) {
      res.statusCode = 503;
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          error:
            err instanceof Error
              ? err.message
              : 'ScopeDesk database initialization failed. Check Vercel environment variables.',
        })
      );
      return;
    }
  }

  return app(req as never, res as never);
}
