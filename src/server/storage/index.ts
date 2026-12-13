import { getStorageDriver } from '../config.js';
import {
  verifyExcelStorageReadable,
  withExcelSession,
} from './excelStore.js';
import {
  verifyGoogleSheetsReadable,
  withGoogleSheetsSession,
} from './googleSheetsStore.js';
import type { StorageSession } from './types.js';

export type { StorageSession, StoredUser } from './types.js';
export { DEMO_PROPOSAL_IDS, WORKSHEET_SCHEMAS } from './types.js';

export async function withStorageSession<T>(
  fn: (session: StorageSession) => Promise<T> | T
): Promise<T> {
  if (getStorageDriver() === 'google_sheets') {
    return withGoogleSheetsSession(fn);
  }
  return withExcelSession(fn);
}

export async function verifyStorageReadable(): Promise<{
  storage: 'google_sheets' | 'excel';
  worksheets: string[];
  spreadsheet_id?: string;
}> {
  if (getStorageDriver() === 'google_sheets') {
    const info = await verifyGoogleSheetsReadable();
    return {
      storage: 'google_sheets',
      worksheets: info.worksheets,
      spreadsheet_id: info.spreadsheetId,
    };
  }
  const info = await verifyExcelStorageReadable();
  return {
    storage: 'excel',
    worksheets: info.worksheets,
  };
}
