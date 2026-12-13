import path from 'node:path';

export const TEST_DATA_DIR = path.resolve(
  process.cwd(),
  `.test-data-${process.pid}`
);

process.env.NODE_ENV = 'test';
process.env.STORAGE_DRIVER = 'excel';
process.env.DATA_DIR = TEST_DATA_DIR;
process.env.SESSION_SECRET = 'test-session-secret-1234567890';
process.env.MCP_ACCESS_TOKEN = 'test-mcp-token-secret-xyz';
