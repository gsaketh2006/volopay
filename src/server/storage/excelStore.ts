import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { getDataDir } from '../config.js';
import type {
  ActivityEventType,
  ActivityLog,
  ClientDecision,
  ClientResponse,
  Proposal,
  ProposalSource,
  ProposalStatus,
  ProposalVersion,
  ProposalVersionStatus,
  ScopeItem,
} from '../../shared/types.js';
import {
  DEMO_PROPOSAL_IDS,
  WORKSHEET_SCHEMAS,
  type StorageSession,
  type StoredUser,
  type StoredVersionData,
  type WorksheetName,
} from './types.js';

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;
const ESCAPED_FORMULA_RE = /^'[=+\-@\t\r]/;

/**
 * Neutralize Excel formula injection (=, +, -, @, tab, CR) by prefixing a literal quote.
 */
export function sanitizeExcelCellString(value: string): string {
  if (!value) return '';
  return FORMULA_PREFIX_RE.test(value) ? `'${value}` : value;
}

function unescapeExcelCellString(value: string): string {
  if (ESCAPED_FORMULA_RE.test(value)) {
    return value.slice(1);
  }
  return value;
}

function extractRawCellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return unescapeExcelCellString(value);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    if ('richText' in value && Array.isArray(value.richText)) {
      return unescapeExcelCellString(value.richText.map((part) => part.text).join(''));
    }
    if ('text' in value && typeof value.text === 'string') {
      return unescapeExcelCellString(value.text);
    }
    if ('result' in value && value.result !== undefined && value.result !== null) {
      return unescapeExcelCellString(String(value.result));
    }
  }
  return '';
}

function extractNumberCell(value: ExcelJS.CellValue): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const parsed = Number(extractRawCellText(value));
  return Number.isFinite(parsed) ? parsed : 0;
}

function parseJsonCell<T>(raw: string, fallback: T): T {
  if (!raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function getExcelPaths() {
  const dataDir = getDataDir();
  return {
    dataDir,
    dbPath: path.join(dataDir, 'database.xlsx'),
    backupPath: path.join(dataDir, 'database.backup.xlsx'),
  };
}

// FIFO mutex queue protecting all workbook reads and writes
let mutexTail: Promise<void> = Promise.resolve();

function withLock<T>(operation: () => Promise<T>): Promise<T> {
  const run = mutexTail.then(operation, operation);
  mutexTail = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

function ensureSheetHeaders(workbook: ExcelJS.Workbook): boolean {
  let modified = false;
  for (const [sheetName, columns] of Object.entries(WORKSHEET_SCHEMAS) as Array<
    [WorksheetName, readonly string[]]
  >) {
    let sheet = workbook.getWorksheet(sheetName);
    if (!sheet) {
      sheet = workbook.addWorksheet(sheetName, {
        views: [{ state: 'frozen', ySplit: 1 }],
      });
      sheet.addRow([...columns]);
      const headerRow = sheet.getRow(1);
      headerRow.font = { bold: true };
      modified = true;
    } else if (sheet.rowCount === 0) {
      sheet.addRow([...columns]);
      sheet.getRow(1).font = { bold: true };
      modified = true;
    }
  }
  return modified;
}

async function renameWithRetry(src: string, dest: string): Promise<void> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      await fs.rename(src, dest);
      return;
    } catch (err) {
      lastError = err;
      await new Promise((r) => setTimeout(r, 25 * (attempt + 1)));
    }
  }
  throw lastError;
}

async function saveWorkbookAtomically(workbook: ExcelJS.Workbook): Promise<void> {
  const { dataDir, dbPath, backupPath } = getExcelPaths();
  await fs.mkdir(dataDir, { recursive: true });

  const tempDbPath = path.join(
    dataDir,
    `database.xlsx.tmp.${process.pid}.${crypto.randomUUID()}`
  );
  const tempBackupPath = path.join(
    dataDir,
    `database.backup.xlsx.tmp.${process.pid}.${crypto.randomUUID()}`
  );

  try {
    await workbook.xlsx.writeFile(tempDbPath);
    const stat = await fs.stat(tempDbPath);
    if (stat.size === 0) {
      throw new Error('Generated temporary Excel workbook is empty');
    }

    if (existsSync(dbPath)) {
      const currentStat = await fs.stat(dbPath);
      if (currentStat.size > 0) {
        await fs.copyFile(dbPath, tempBackupPath);
        await renameWithRetry(tempBackupPath, backupPath);
      }
    }

    await renameWithRetry(tempDbPath, dbPath);
  } catch (error) {
    await fs.rm(tempDbPath, { force: true }).catch(() => {});
    await fs.rm(tempBackupPath, { force: true }).catch(() => {});
    throw error;
  }
}

async function loadOrInitializeWorkbook(): Promise<{
  workbook: ExcelJS.Workbook;
  createdOrRepaired: boolean;
}> {
  const { dataDir, dbPath, backupPath } = getExcelPaths();
  await fs.mkdir(dataDir, { recursive: true });

  const workbook = new ExcelJS.Workbook();
  let createdOrRepaired = false;

  if (existsSync(dbPath)) {
    try {
      await workbook.xlsx.readFile(dbPath);
    } catch (primaryErr) {
      if (existsSync(backupPath)) {
        console.warn(
          '[ScopeDesk] Primary database.xlsx could not be read; restoring from database.backup.xlsx:',
          primaryErr
        );
        await workbook.xlsx.readFile(backupPath);
        createdOrRepaired = true;
      } else {
        throw primaryErr;
      }
    }
  } else if (existsSync(backupPath)) {
    await workbook.xlsx.readFile(backupPath);
    createdOrRepaired = true;
  } else {
    createdOrRepaired = true;
  }

  if (ensureSheetHeaders(workbook)) {
    createdOrRepaired = true;
  }

  if (createdOrRepaired) {
    await saveWorkbookAtomically(workbook);
  }

  return { workbook, createdOrRepaired };
}

function getColumnMap(sheet: ExcelJS.Worksheet, expectedCols: readonly string[]): Map<string, number> {
  const map = new Map<string, number>();
  const headerRow = sheet.getRow(1);
  headerRow.eachCell((cell, colNumber) => {
    const name = extractRawCellText(cell.value).trim();
    if (name) map.set(name, colNumber);
  });
  expectedCols.forEach((col, idx) => {
    if (!map.has(col)) {
      map.set(col, idx + 1);
    }
  });
  return map;
}

function writeRowValues(
  row: ExcelJS.Row,
  colMap: Map<string, number>,
  record: Record<string, string | number>
): void {
  for (const [key, val] of Object.entries(record)) {
    const colIdx = colMap.get(key);
    if (!colIdx) continue;
    const cell = row.getCell(colIdx);
    if (typeof val === 'number') {
      cell.value = val;
    } else {
      cell.value = sanitizeExcelCellString(val);
      cell.numFmt = '@';
    }
  }
}

function readSheetRecords(
  workbook: ExcelJS.Workbook,
  sheetName: WorksheetName
): Array<{ rowNumber: number; get(col: string): ExcelJS.CellValue }> {
  const sheet = workbook.getWorksheet(sheetName);
  if (!sheet) return [];
  const colMap = getColumnMap(sheet, WORKSHEET_SCHEMAS[sheetName]);
  const records: Array<{ rowNumber: number; get(col: string): ExcelJS.CellValue }> = [];

  for (let r = 2; r <= sheet.rowCount; r += 1) {
    const row = sheet.getRow(r);
    if (!row.hasValues) continue;
    const idCol = WORKSHEET_SCHEMAS[sheetName][0];
    const idVal = extractRawCellText(row.getCell(colMap.get(idCol) ?? 1).value).trim();
    if (!idVal) continue;

    records.push({
      rowNumber: r,
      get(col: string) {
        const idx = colMap.get(col);
        return idx ? row.getCell(idx).value : null;
      },
    });
  }
  return records;
}

function rowToUser(row: { get(col: string): ExcelJS.CellValue }): StoredUser {
  return {
    user_id: extractRawCellText(row.get('user_id')),
    name: extractRawCellText(row.get('name')),
    email: extractRawCellText(row.get('email')).toLowerCase(),
    password_hash: extractRawCellText(row.get('password_hash')),
    created_at: extractRawCellText(row.get('created_at')),
  };
}

function rowToProposal(
  row: { get(col: string): ExcelJS.CellValue },
  userId: string,
  versionsByProposal: Map<string, ProposalVersion[]>
): Proposal {
  const id = extractRawCellText(row.get('proposal_id'));
  const versions = versionsByProposal.get(id) ?? [];
  const latestVersion = versions[0];
  const currentVersionNumber =
    versions.length > 0 ? Math.max(...versions.map((v) => v.version_number)) + (extractRawCellText(row.get('status')) === 'draft' ? 1 : 0) : 1;

  const shareTokenRaw = extractRawCellText(row.get('share_token')).trim();
  const shareToken = shareTokenRaw || null;
  const matchingVersion = shareToken
    ? versions.find((v) => v.share_token === shareToken)
    : latestVersion && extractRawCellText(row.get('status')) !== 'draft'
      ? latestVersion
      : undefined;

  return {
    id,
    user_id: userId,
    title: extractRawCellText(row.get('title')),
    client_name: extractRawCellText(row.get('client_name')),
    client_email: extractRawCellText(row.get('client_email')),
    overview: extractRawCellText(row.get('overview')),
    objectives: parseJsonCell<string[]>(extractRawCellText(row.get('objectives')), []),
    scope_items: parseJsonCell<ScopeItem[]>(extractRawCellText(row.get('scope_of_work')), []),
    deliverables: parseJsonCell<string[]>(extractRawCellText(row.get('deliverables')), []),
    exclusions: parseJsonCell<string[]>(extractRawCellText(row.get('exclusions')), []),
    duration: extractRawCellText(row.get('duration')),
    budget: extractNumberCell(row.get('budget')),
    currency: extractRawCellText(row.get('currency')) || 'INR',
    payment_terms: extractRawCellText(row.get('payment_terms')),
    additional_terms: extractRawCellText(row.get('additional_terms')),
    status: (extractRawCellText(row.get('status')) as ProposalStatus) || 'draft',
    source: (extractRawCellText(row.get('created_by')) as ProposalSource) || 'Manual',
    is_demo: DEMO_PROPOSAL_IDS.has(id),
    current_version_number: currentVersionNumber,
    published_version_id: matchingVersion?.id ?? null,
    share_token: shareToken,
    created_at: extractRawCellText(row.get('created_at')),
    updated_at: extractRawCellText(row.get('updated_at')),
  };
}

function rowToVersion(row: { get(col: string): ExcelJS.CellValue }): ProposalVersion {
  const versionId = extractRawCellText(row.get('version_id'));
  const proposalId = extractRawCellText(row.get('proposal_id'));
  const versionNumber = extractNumberCell(row.get('version_number')) || 1;
  const publishedAt = extractRawCellText(row.get('published_at'));
  const parsed = parseJsonCell<StoredVersionData>(
    extractRawCellText(row.get('proposal_data')),
    {
      title: '',
      client_name: '',
      client_email: '',
      overview: '',
      objectives: [],
      scope_items: [],
      deliverables: [],
      exclusions: [],
      duration: '',
      budget: 0,
      currency: 'INR',
      payment_terms: '',
      additional_terms: '',
      workspace_name: '',
      author_name: '',
      source: 'Manual',
      share_token: '',
      status: 'awaiting_approval',
    }
  );

  return {
    id: versionId,
    proposal_id: proposalId,
    version_number: versionNumber,
    share_token: parsed.share_token,
    status: parsed.status,
    snapshot: {
      title: parsed.title,
      client_name: parsed.client_name,
      client_email: parsed.client_email,
      overview: parsed.overview,
      objectives: parsed.objectives,
      scope_items: parsed.scope_items,
      deliverables: parsed.deliverables,
      exclusions: parsed.exclusions,
      duration: parsed.duration,
      budget: parsed.budget,
      currency: parsed.currency,
      payment_terms: parsed.payment_terms,
      additional_terms: parsed.additional_terms,
      workspace_name: parsed.workspace_name,
      author_name: parsed.author_name,
      source: parsed.source,
    },
    published_at: publishedAt,
  };
}

function parseResponderFromFeedback(rawFeedback: string): {
  responder_name: string;
  feedback: string;
} {
  const idx = rawFeedback.indexOf('::');
  if (idx > 0) {
    return {
      responder_name: rawFeedback.slice(0, idx).trim(),
      feedback: rawFeedback.slice(idx + 2).trim(),
    };
  }
  return {
    responder_name: 'Client',
    feedback: rawFeedback.trim(),
  };
}

export function formatResponseFeedbackCell(responderName: string, feedback: string): string {
  const name = responderName.trim() || 'Client';
  const note = feedback.trim();
  return note ? `${name}:: ${note}` : `${name}::`;
}

function rowToClientResponse(row: { get(col: string): ExcelJS.CellValue }): ClientResponse {
  const rawFeedback = extractRawCellText(row.get('feedback'));
  const parsed = parseResponderFromFeedback(rawFeedback);
  return {
    id: extractRawCellText(row.get('response_id')),
    proposal_id: extractRawCellText(row.get('proposal_id')),
    proposal_version_id: extractRawCellText(row.get('version_id')),
    decision: extractRawCellText(row.get('response')) as ClientDecision,
    feedback: parsed.feedback,
    responder_name: parsed.responder_name,
    responded_at: extractRawCellText(row.get('responded_at')),
  };
}

function inferActivitySource(action: string): ActivityLog['source'] {
  if (action === 'proposal_created_claude' || action === 'mcp_connected' || action === 'proposal_edited_claude') {
    return 'Claude';
  }
  if (action === 'client_approved_proposal' || action === 'client_requested_changes') {
    return 'Client';
  }
  return 'Freelancer';
}

function inferActivityActor(action: string, description: string): string {
  if (action === 'proposal_created_claude' || action === 'mcp_connected' || action === 'proposal_edited_claude') {
    return 'Claude (MCP)';
  }
  if (action === 'client_approved_proposal' || action === 'client_requested_changes') {
    const match = description.match(/^(.+?)\s+(approved|requested changes)/);
    return match?.[1] || 'Client';
  }
  return 'Workspace Reviewer';
}

function rowToActivityLog(
  row: { get(col: string): ExcelJS.CellValue },
  userId: string,
  proposalTitles: Map<string, string>
): ActivityLog {
  const proposalIdRaw = extractRawCellText(row.get('proposal_id')).trim();
  const proposalId = proposalIdRaw || null;
  const action = extractRawCellText(row.get('action')) as ActivityEventType;
  const description = extractRawCellText(row.get('description'));
  const timestamp = extractRawCellText(row.get('timestamp'));

  return {
    id: extractRawCellText(row.get('activity_id')),
    user_id: userId,
    proposal_id: proposalId,
    proposal_title: proposalId ? (proposalTitles.get(proposalId) ?? null) : null,
    event_type: action,
    actor: inferActivityActor(action, description),
    source: inferActivitySource(action),
    summary: description,
    metadata: {},
    created_at: timestamp,
  };
}

export class WorkbookSession implements StorageSession {
  private dirty = false;

  constructor(private readonly workbook: ExcelJS.Workbook) {}

  markDirty() {
    this.dirty = true;
  }

  isDirty(): boolean {
    return this.dirty;
  }

  getUsers(): StoredUser[] {
    return readSheetRecords(this.workbook, 'Users').map(rowToUser);
  }

  upsertUser(user: StoredUser): void {
    const sheet = this.workbook.getWorksheet('Users')!;
    const colMap = getColumnMap(sheet, WORKSHEET_SCHEMAS.Users);
    const rows = readSheetRecords(this.workbook, 'Users');
    const existing = rows.find(
      (r) => extractRawCellText(r.get('email')).toLowerCase() === user.email.toLowerCase()
    );

    if (existing) {
      writeRowValues(sheet.getRow(existing.rowNumber), colMap, {
        name: user.name,
        email: user.email.toLowerCase(),
        password_hash: user.password_hash,
      });
    } else {
      const added = sheet.addRow([]);
      writeRowValues(added, colMap, {
        user_id: user.user_id,
        name: user.name,
        email: user.email.toLowerCase(),
        password_hash: user.password_hash,
        created_at: user.created_at,
      });
    }
    this.markDirty();
  }

  private getVersionsGrouped(): Map<string, ProposalVersion[]> {
    const grouped = new Map<string, ProposalVersion[]>();
    for (const row of readSheetRecords(this.workbook, 'Proposal_Versions')) {
      const version = rowToVersion(row);
      const list = grouped.get(version.proposal_id) ?? [];
      list.push(version);
      grouped.set(version.proposal_id, list);
    }
    for (const list of grouped.values()) {
      list.sort((a, b) => b.version_number - a.version_number);
    }
    return grouped;
  }

  getProposals(userId: string): Proposal[] {
    const groupedVersions = this.getVersionsGrouped();
    return readSheetRecords(this.workbook, 'Proposals')
      .map((row) => rowToProposal(row, userId, groupedVersions))
      .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
  }

  getProposalById(userId: string, proposalId: string): Proposal | null {
    return this.getProposals(userId).find((p) => p.id === proposalId) ?? null;
  }

  insertProposal(record: {
    proposal_id: string;
    title: string;
    client_name: string;
    client_email: string;
    overview: string;
    objectives: string[];
    scope_items: ScopeItem[];
    deliverables: string[];
    exclusions: string[];
    duration: string;
    budget: number;
    currency: string;
    payment_terms: string;
    additional_terms: string;
    status: ProposalStatus;
    created_by: ProposalSource;
    share_token: string | null;
    created_at: string;
    updated_at: string;
  }): void {
    const sheet = this.workbook.getWorksheet('Proposals')!;
    const colMap = getColumnMap(sheet, WORKSHEET_SCHEMAS.Proposals);
    const added = sheet.addRow([]);
    writeRowValues(added, colMap, {
      proposal_id: record.proposal_id,
      title: record.title,
      client_name: record.client_name,
      client_email: record.client_email,
      overview: record.overview,
      objectives: JSON.stringify(record.objectives),
      scope_of_work: JSON.stringify(record.scope_items),
      deliverables: JSON.stringify(record.deliverables),
      exclusions: JSON.stringify(record.exclusions),
      duration: record.duration,
      budget: record.budget,
      currency: record.currency,
      payment_terms: record.payment_terms,
      additional_terms: record.additional_terms,
      status: record.status,
      created_by: record.created_by,
      share_token: record.share_token ?? '',
      created_at: record.created_at,
      updated_at: record.updated_at,
    });
    this.markDirty();
  }

  updateProposalFields(
    proposalId: string,
    updates: Partial<{
      title: string;
      client_name: string;
      client_email: string;
      overview: string;
      objectives: string[];
      scope_items: ScopeItem[];
      deliverables: string[];
      exclusions: string[];
      duration: string;
      budget: number;
      currency: string;
      payment_terms: string;
      additional_terms: string;
      status: ProposalStatus;
      share_token: string | null;
      updated_at: string;
    }>
  ): boolean {
    const sheet = this.workbook.getWorksheet('Proposals')!;
    const colMap = getColumnMap(sheet, WORKSHEET_SCHEMAS.Proposals);
    const rows = readSheetRecords(this.workbook, 'Proposals');
    const target = rows.find((r) => extractRawCellText(r.get('proposal_id')) === proposalId);
    if (!target) return false;

    const mapped: Record<string, string | number> = {};
    if (updates.title !== undefined) mapped.title = updates.title;
    if (updates.client_name !== undefined) mapped.client_name = updates.client_name;
    if (updates.client_email !== undefined) mapped.client_email = updates.client_email;
    if (updates.overview !== undefined) mapped.overview = updates.overview;
    if (updates.objectives !== undefined) mapped.objectives = JSON.stringify(updates.objectives);
    if (updates.scope_items !== undefined) mapped.scope_of_work = JSON.stringify(updates.scope_items);
    if (updates.deliverables !== undefined) mapped.deliverables = JSON.stringify(updates.deliverables);
    if (updates.exclusions !== undefined) mapped.exclusions = JSON.stringify(updates.exclusions);
    if (updates.duration !== undefined) mapped.duration = updates.duration;
    if (updates.budget !== undefined) mapped.budget = updates.budget;
    if (updates.currency !== undefined) mapped.currency = updates.currency;
    if (updates.payment_terms !== undefined) mapped.payment_terms = updates.payment_terms;
    if (updates.additional_terms !== undefined) mapped.additional_terms = updates.additional_terms;
    if (updates.status !== undefined) mapped.status = updates.status;
    if (updates.share_token !== undefined) mapped.share_token = updates.share_token ?? '';
    if (updates.updated_at !== undefined) mapped.updated_at = updates.updated_at;

    writeRowValues(sheet.getRow(target.rowNumber), colMap, mapped);
    this.markDirty();
    return true;
  }

  deleteProposal(proposalId: string): boolean {
    const sheet = this.workbook.getWorksheet('Proposals')!;
    const rows = readSheetRecords(this.workbook, 'Proposals');
    const target = rows.find((r) => extractRawCellText(r.get('proposal_id')) === proposalId);
    if (!target) return false;
    sheet.spliceRows(target.rowNumber, 1);
    this.markDirty();
    return true;
  }

  getVersionsByProposalId(proposalId: string): ProposalVersion[] {
    return this.getVersionsGrouped().get(proposalId) ?? [];
  }

  findVersionByShareToken(shareToken: string): ProposalVersion | null {
    for (const row of readSheetRecords(this.workbook, 'Proposal_Versions')) {
      const version = rowToVersion(row);
      if (version.share_token === shareToken) {
        return version;
      }
    }
    return null;
  }

  insertVersion(version: ProposalVersion): void {
    const sheet = this.workbook.getWorksheet('Proposal_Versions')!;
    const colMap = getColumnMap(sheet, WORKSHEET_SCHEMAS.Proposal_Versions);
    const added = sheet.addRow([]);
    const storedData: StoredVersionData = {
      ...version.snapshot,
      share_token: version.share_token,
      status: version.status,
    };
    writeRowValues(added, colMap, {
      version_id: version.id,
      proposal_id: version.proposal_id,
      version_number: version.version_number,
      proposal_data: JSON.stringify(storedData),
      published_at: version.published_at,
    });
    this.markDirty();
  }

  updateVersionStatus(versionId: string, status: ProposalVersionStatus): boolean {
    const sheet = this.workbook.getWorksheet('Proposal_Versions')!;
    const colMap = getColumnMap(sheet, WORKSHEET_SCHEMAS.Proposal_Versions);
    const rows = readSheetRecords(this.workbook, 'Proposal_Versions');
    const target = rows.find((r) => extractRawCellText(r.get('version_id')) === versionId);
    if (!target) return false;

    const current = rowToVersion(target);
    const storedData: StoredVersionData = {
      ...current.snapshot,
      share_token: current.share_token,
      status,
    };
    writeRowValues(sheet.getRow(target.rowNumber), colMap, {
      proposal_data: JSON.stringify(storedData),
    });
    this.markDirty();
    return true;
  }

  supersedeAwaitingVersions(proposalId: string): void {
    const versions = this.getVersionsByProposalId(proposalId);
    for (const ver of versions) {
      if (ver.status === 'awaiting_approval') {
        this.updateVersionStatus(ver.id, 'superseded');
      }
    }
  }

  getResponsesByProposalId(proposalId: string): ClientResponse[] {
    return readSheetRecords(this.workbook, 'Client_Responses')
      .map(rowToClientResponse)
      .filter((r) => r.proposal_id === proposalId)
      .sort((a, b) => Date.parse(b.responded_at) - Date.parse(a.responded_at));
  }

  findResponseByVersionId(versionId: string): ClientResponse | null {
    for (const row of readSheetRecords(this.workbook, 'Client_Responses')) {
      const resp = rowToClientResponse(row);
      if (resp.proposal_version_id === versionId) {
        return resp;
      }
    }
    return null;
  }

  insertClientResponse(params: {
    response_id: string;
    proposal_id: string;
    version_id: string;
    response: ClientDecision;
    responder_name: string;
    feedback: string;
    responded_at: string;
  }): ClientResponse {
    const sheet = this.workbook.getWorksheet('Client_Responses')!;
    const colMap = getColumnMap(sheet, WORKSHEET_SCHEMAS.Client_Responses);
    const added = sheet.addRow([]);
    const storedFeedback = formatResponseFeedbackCell(params.responder_name, params.feedback);

    writeRowValues(added, colMap, {
      response_id: params.response_id,
      proposal_id: params.proposal_id,
      version_id: params.version_id,
      response: params.response,
      feedback: storedFeedback,
      responded_at: params.responded_at,
    });
    this.markDirty();

    return {
      id: params.response_id,
      proposal_id: params.proposal_id,
      proposal_version_id: params.version_id,
      decision: params.response,
      feedback: params.feedback.trim(),
      responder_name: params.responder_name.trim() || 'Client',
      responded_at: params.responded_at,
    };
  }

  getActivityLogs(userId: string, limit = 100): ActivityLog[] {
    const titleMap = new Map<string, string>();
    for (const row of readSheetRecords(this.workbook, 'Proposals')) {
      titleMap.set(
        extractRawCellText(row.get('proposal_id')),
        extractRawCellText(row.get('title'))
      );
    }

    return readSheetRecords(this.workbook, 'Activity_Logs')
      .map((row) => rowToActivityLog(row, userId, titleMap))
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .slice(0, limit);
  }

  appendActivityLog(entry: {
    activity_id?: string;
    proposal_id?: string | null;
    action: string;
    description: string;
    timestamp?: string;
  }): void {
    const sheet = this.workbook.getWorksheet('Activity_Logs')!;
    const colMap = getColumnMap(sheet, WORKSHEET_SCHEMAS.Activity_Logs);
    const added = sheet.addRow([]);
    writeRowValues(added, colMap, {
      activity_id: entry.activity_id ?? crypto.randomUUID(),
      proposal_id: entry.proposal_id ?? '',
      action: entry.action,
      description: entry.description,
      timestamp: entry.timestamp ?? new Date().toISOString(),
    });
    this.markDirty();
  }
}

export async function withExcelSession<T>(
  fn: (session: WorkbookSession) => Promise<T> | T
): Promise<T> {
  return withLock(async () => {
    const { workbook } = await loadOrInitializeWorkbook();
    const session = new WorkbookSession(workbook);
    const result = await fn(session);
    if (session.isDirty()) {
      await saveWorkbookAtomically(workbook);
    }
    return result;
  });
}

export async function verifyExcelStorageReadable(): Promise<{
  dbPath: string;
  sizeBytes: number;
  worksheets: string[];
}> {
  return withLock(async () => {
    const { workbook } = await loadOrInitializeWorkbook();
    const { dbPath } = getExcelPaths();
    const stat = await fs.stat(dbPath);
    return {
      dbPath,
      sizeBytes: stat.size,
      worksheets: workbook.worksheets.map((ws) => ws.name),
    };
  });
}
