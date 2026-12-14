import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { ZodError } from 'zod';
import { config } from './config.js';
import { AppError } from './errors.js';
import { authRouter } from './routes/authRoutes.js';
import { healthRouter } from './routes/healthRoutes.js';
import { mcpRouter } from './routes/mcpRoutes.js';
import { proposalRouter } from './routes/proposalRoutes.js';
import { publicRouter } from './routes/publicRoutes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp() {
  const app = express();

  // Render and reverse proxies terminate TLS in front of Node
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
    })
  );

  app.use(
    cors({
      origin: true,
      credentials: true,
      exposedHeaders: ['mcp-session-id'],
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests, please try again shortly.' },
  });

  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many login attempts, please wait a few minutes.' },
  });

  app.use(healthRouter);
  app.use('/api/auth/login', loginLimiter);
  app.use('/api/auth', apiLimiter, authRouter);
  app.use('/api/public', apiLimiter, publicRouter);
  app.use('/api', apiLimiter, proposalRouter);
  app.use('/mcp', apiLimiter, mcpRouter);

  // Serve built Vite frontend in production (or whenever dist/client exists)
  const clientDistDir = path.resolve(__dirname, '../../client');
  const altClientDistDir = path.resolve(process.cwd(), 'dist/client');
  const staticDir = fs.existsSync(path.join(clientDistDir, 'index.html'))
    ? clientDistDir
    : fs.existsSync(path.join(altClientDistDir, 'index.html'))
      ? altClientDistDir
      : null;

  if (
    staticDir &&
    process.env.VERCEL !== '1' &&
    (config.isProduction || process.env.SERVE_STATIC === 'true')
  ) {
    app.use(express.static(staticDir));
    app.get('*', (req, res, next) => {
      if (
        req.path.startsWith('/api') ||
        req.path.startsWith('/mcp') ||
        req.path.startsWith('/.well-known') ||
        req.path === '/health'
      ) {
        next();
        return;
      }
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      res.status(err.statusCode).json({
        error: err.message,
        details: err.details,
      });
      return;
    }

    if (err instanceof ZodError) {
      res.status(400).json({
        error: 'Validation failed',
        details: err.flatten(),
      });
      return;
    }

    console.error('[ScopeDesk] Unhandled error:', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
