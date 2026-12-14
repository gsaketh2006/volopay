import { Router } from 'express';
import { getMissingProductionEnvVars } from '../config.js';
import { verifyStorageReadable } from '../storage/index.js';

export const healthRouter = Router();

healthRouter.get('/health', async (_req, res) => {
  try {
    const missingEnv = getMissingProductionEnvVars();
    const info = await verifyStorageReadable();
    if (missingEnv.length > 0) {
      res.status(503).json({
        status: 'error',
        service: 'scopedesk',
        storage: info.storage,
        ...(info.spreadsheet_id ? { spreadsheet_id: info.spreadsheet_id } : {}),
        error: `Missing required production environment variable(s): ${missingEnv.join(', ')}`,
        timestamp: new Date().toISOString(),
      });
      return;
    }

    res.json({
      status: 'ok',
      service: 'scopedesk',
      storage: info.storage,
      ...(info.spreadsheet_id ? { spreadsheet_id: info.spreadsheet_id } : {}),
      worksheets: info.worksheets,
      uptime_seconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    res.status(503).json({
      status: 'error',
      service: 'scopedesk',
      storage: 'unavailable',
      error: error instanceof Error ? error.message : 'Storage health check failed',
      timestamp: new Date().toISOString(),
    });
  }
});
