import {
  config,
  getGoogleSpreadsheetId,
  getMissingProductionEnvVars,
  getStorageDriver,
} from './config.js';
import { createApp } from './app.js';
import { initializeDatabase } from './storage/init.js';

async function main() {
  const missingEnv = getMissingProductionEnvVars();
  if (missingEnv.length > 0) {
    throw new Error(`Missing required environment variable(s): ${missingEnv.join(', ')}`);
  }

  const driver = getStorageDriver();
  if (driver === 'google_sheets') {
    console.log(
      `[ScopeDesk] Using Google Sheets database (spreadsheet: ${getGoogleSpreadsheetId()}).`
    );
  } else {
    console.log(
      '[ScopeDesk] Google Service Account credentials not configured; using local Excel workbook (database.xlsx).'
    );
  }

  // Ensure sheets, headers, and reviewer account exist without overwriting existing records
  await initializeDatabase();

  const app = createApp();
  const server = app.listen(config.port, () => {
    console.log(`[ScopeDesk] Server listening on port ${config.port} (${config.nodeEnv})`);
  });

  const shutdown = () => {
    server.close(() => {
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[ScopeDesk] Fatal startup error:', err);
  process.exit(1);
});
