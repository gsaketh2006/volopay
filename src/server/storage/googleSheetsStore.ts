import crypto from 'node:crypto';
import {
  config,
  getGoogleCredentials,
  getGoogleSpreadsheetId,
  type ServiceAccountCredentials,
} from '../config.js';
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

interface CachedToken {
  accessToken: string;
  expiresAtMs: number;
  cacheKey: string;
}

let cachedToken: CachedToken | null = null;
let mutexTail: Promise<void> = Promise.resolve();
const initializedSheetIds = new Map<string, Map<WorksheetName, number>>();

function withLock<T>(operation: () => Promise<T>): Promise<T> {
  const run = mutexTail.then(operation, operation);
  mutexTail = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

export function resetGoogleSheetsCache() {
  cachedToken = null;
  initializedSheetIds.clear();
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

async function getAccessToken(creds: ServiceAccountCredentials): Promise<string> {
  const cacheKey = `${creds.clientEmail}:${creds.tokenUri}`;
  if (
    cachedToken &&
    cachedToken.cacheKey === cacheKey &&
    cachedToken.expiresAtMs > Date.now() + 60_000
  ) {
    return cachedToken.accessToken;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claimSet = base64UrlEncode(
    JSON.stringify({
      iss: creds.clientEmail,
      scope: 'https://www.googleapis.com/auth/spreadsheets',
      aud: creds.tokenUri,
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );

  const signingInput = `${header}.${claimSet}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign(creds.privateKey).toString('base64url');
  const assertion = `${signingInput}.${signature}`;

  const response = await fetch(creds.tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
  });

  if (!response.ok) {
    const errText = await response.text();
    if (errText.includes('Invalid JWT Signature')) {
      throw new Error(
        `Google OAuth token exchange failed (400): Invalid JWT Signature. The service account private key in GOOGLE_SERVICE_ACCOUNT_JSON / service-account.json has likely been deleted, revoked, or malformed. Download a fresh JSON key from Google Cloud Console. Raw response: ${errText}`
      );
    }
    throw new Error(`Google OAuth token exchange failed (${response.status}): ${errText}`);
  }

  const tokenData = (await response.json()) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!tokenData.access_token) {
    throw new Error('Google OAuth response did not include access_token');
  }

  cachedToken = {
    accessToken: tokenData.access_token,
    expiresAtMs: Date.now() + (tokenData.expires_in ?? 3600) * 1000,
    cacheKey,
  };
  return tokenData.access_token;
}

async function sheetsRequest<T>(
  path: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<T> {
  const url = `${config.googleSheetsApiBaseUrl}${path}`;
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(url, { ...init, headers });
  if (!response.ok) {
    const text = await response.text();
    if (response.status === 403) {
      throw new Error(
        `Google Sheets access denied (403). Make sure the spreadsheet is shared as Editor with your Service Account email. Details: ${text}`
      );
    }
    throw new Error(`Google Sheets API error (${response.status}): ${text}`);
  }
  return (await response.json()) as T;
}

function columnLetter(colCount: number): string {
  let n = colCount;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters || 'A';
}

function sheetRange(name: WorksheetName): string {
  const lastCol = columnLetter(WORKSHEET_SCHEMAS[name].length);
  return `${name}!A:${lastCol}`;
}

function headerRange(name: WorksheetName): string {
  const lastCol = columnLetter(WORKSHEET_SCHEMAS[name].length);
  return `${name}!A1:${lastCol}1`;
}

async function ensureWorksheets(
  spreadsheetId: string,
  accessToken: string
): Promise<Map<WorksheetName, number>> {
  const existingCache = initializedSheetIds.get(spreadsheetId);
  if (existingCache && existingCache.size === Object.keys(WORKSHEET_SCHEMAS).length) {
    return existingCache;
  }

  const meta = await sheetsRequest<{
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  }>(`/spreadsheets/${spreadsheetId}?fields=sheets.properties`, accessToken);

  const sheetIdMap = new Map<WorksheetName, number>();
  const existingTitles = new Map<string, number>();
  for (const s of meta.sheets ?? []) {
    if (s.properties?.title && typeof s.properties.sheetId === 'number') {
      existingTitles.set(s.properties.title, s.properties.sheetId);
    }
  }

  const missingNames = (Object.keys(WORKSHEET_SCHEMAS) as WorksheetName[]).filter(
    (name) => !existingTitles.has(name)
  );

  if (missingNames.length > 0) {
    const batchRes = await sheetsRequest<{
      replies?: Array<{ addSheet?: { properties?: { sheetId?: number; title?: string } } }>;
    }>(`/spreadsheets/${spreadsheetId}:batchUpdate`, accessToken, {
      method: 'POST',
      body: JSON.stringify({
        requests: missingNames.map((title) => ({
          addSheet: {
            properties: {
              title,
              gridProperties: { frozenRowCount: 1 },
            },
          },
        })),
      }),
    });

    for (const reply of batchRes.replies ?? []) {
      const props = reply.addSheet?.properties;
      if (props?.title && typeof props.sheetId === 'number') {
        existingTitles.set(props.title, props.sheetId);
      }
    }
  }

  for (const name of Object.keys(WORKSHEET_SCHEMAS) as WorksheetName[]) {
    const id = existingTitles.get(name);
    if (id !== undefined) {
      sheetIdMap.set(name, id);
    }
  }

  // Ensure header rows exist on any newly created sheets or empty sheets
  const headerCheck = await sheetsRequest<{
    valueRanges?: Array<{ range?: string; values?: string[][] }>;
  }>(
    `/spreadsheets/${spreadsheetId}/values:batchGet?${(Object.keys(WORKSHEET_SCHEMAS) as WorksheetName[])
      .map((n) => `ranges=${encodeURIComponent(headerRange(n))}`)
      .join('&')}`,
    accessToken
  );

  const headersToWrite: Array<{ range: string; values: string[][] }> = [];
  (Object.keys(WORKSHEET_SCHEMAS) as WorksheetName[]).forEach((name, idx) => {
    const existingRow = headerCheck.valueRanges?.[idx]?.values?.[0];
    if (!existingRow || existingRow.length === 0) {
      headersToWrite.push({
        range: headerRange(name),
        values: [[...WORKSHEET_SCHEMAS[name]]],
      });
    }
  });

  if (headersToWrite.length > 0) {
    await sheetsRequest(`/spreadsheets/${spreadsheetId}/values:batchUpdate`, accessToken, {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: headersToWrite,
      }),
    });
  }

  initializedSheetIds.set(spreadsheetId, sheetIdMap);
  return sheetIdMap;
}

function parseJson<T>(raw: string | undefined, fallback: T): T {
  if (!raw || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function sanitizeSheetCell(val: string | number): string | number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  return val;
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

function formatResponseFeedbackCell(responderName: string, feedback: string): string {
  const name = responderName.trim() || 'Client';
  const note = feedback.trim();
  return note ? `${name}:: ${note}` : `${name}::`;
}

function inferActivitySource(action: string): ActivityLog['source'] {
  if (
    action === 'proposal_created_claude' ||
    action === 'mcp_connected' ||
    action === 'proposal_edited_claude'
  ) {
    return 'Claude';
  }
  if (action === 'client_approved_proposal' || action === 'client_requested_changes') {
    return 'Client';
  }
  return 'Freelancer';
}

function inferActivityActor(action: string, description: string): string {
  if (
    action === 'proposal_created_claude' ||
    action === 'mcp_connected' ||
    action === 'proposal_edited_claude'
  ) {
    return 'Claude (MCP)';
  }
  if (action === 'client_approved_proposal' || action === 'client_requested_changes') {
    const match = description.match(/^(.+?)\s+(approved|requested changes)/);
    return match?.[1] || 'Client';
  }
  return 'Workspace Reviewer';
}

interface SheetRowRecord {
  rowNumber: number; // 1-based sheet row index
  values: string[];
}

class GoogleSheetsSession implements StorageSession {
  private readonly rowsBySheet = new Map<WorksheetName, SheetRowRecord[]>();
  private readonly updatedRanges: Array<{ range: string; values: Array<Array<string | number>> }> =
    [];
  private readonly appendedRows = new Map<WorksheetName, Array<Array<string | number>>>();
  private readonly deletedRows: Array<{ sheetName: WorksheetName; rowNumber: number }> = [];

  constructor(initialData: Map<WorksheetName, string[][]>) {
    for (const name of Object.keys(WORKSHEET_SCHEMAS) as WorksheetName[]) {
      const rawRows = initialData.get(name) ?? [];
      const records: SheetRowRecord[] = [];
      for (let i = 1; i < rawRows.length; i += 1) {
        const vals = rawRows[i] ?? [];
        if (vals[0] && String(vals[0]).trim()) {
          records.push({ rowNumber: i + 1, values: vals.map((v) => String(v ?? '')) });
        }
      }
      this.rowsBySheet.set(name, records);
    }
  }

  hasMutations(): boolean {
    return (
      this.updatedRanges.length > 0 ||
      this.appendedRows.size > 0 ||
      this.deletedRows.length > 0
    );
  }

  private getColIndex(sheetName: WorksheetName, colName: string): number {
    return (WORKSHEET_SCHEMAS[sheetName] as readonly string[]).indexOf(colName);
  }

  private getCell(sheetName: WorksheetName, row: SheetRowRecord, colName: string): string {
    const idx = this.getColIndex(sheetName, colName);
    return idx >= 0 ? (row.values[idx] ?? '') : '';
  }

  private queueRowUpdate(sheetName: WorksheetName, row: SheetRowRecord) {
    const cols = WORKSHEET_SCHEMAS[sheetName];
    const fullRow: Array<string | number> = cols.map((_, idx) =>
      sanitizeSheetCell(row.values[idx] ?? '')
    );
    const lastCol = columnLetter(cols.length);
    this.updatedRanges.push({
      range: `${sheetName}!A${row.rowNumber}:${lastCol}${row.rowNumber}`,
      values: [fullRow],
    });
  }

  private queueRowAppend(sheetName: WorksheetName, values: Array<string | number>) {
    const list = this.appendedRows.get(sheetName) ?? [];
    list.push(values.map(sanitizeSheetCell));
    this.appendedRows.set(sheetName, list);
  }

  getUsers(): StoredUser[] {
    return (this.rowsBySheet.get('Users') ?? []).map((r) => ({
      user_id: this.getCell('Users', r, 'user_id'),
      name: this.getCell('Users', r, 'name'),
      email: this.getCell('Users', r, 'email').toLowerCase(),
      password_hash: this.getCell('Users', r, 'password_hash'),
      created_at: this.getCell('Users', r, 'created_at'),
    }));
  }

  upsertUser(user: StoredUser): void {
    const rows = this.rowsBySheet.get('Users') ?? [];
    const existing = rows.find(
      (r) => this.getCell('Users', r, 'email').toLowerCase() === user.email.toLowerCase()
    );
    if (existing) {
      existing.values[1] = user.name;
      existing.values[2] = user.email.toLowerCase();
      existing.values[3] = user.password_hash;
      this.queueRowUpdate('Users', existing);
    } else {
      const vals = [
        user.user_id,
        user.name,
        user.email.toLowerCase(),
        user.password_hash,
        user.created_at,
      ];
      rows.push({ rowNumber: rows.length + 2, values: vals });
      this.queueRowAppend('Users', vals);
    }
  }

  private toVersion(r: SheetRowRecord): ProposalVersion {
    const versionId = this.getCell('Proposal_Versions', r, 'version_id');
    const proposalId = this.getCell('Proposal_Versions', r, 'proposal_id');
    const versionNumber = Number(this.getCell('Proposal_Versions', r, 'version_number')) || 1;
    const publishedAt = this.getCell('Proposal_Versions', r, 'published_at');
    const parsed = parseJson<StoredVersionData>(
      this.getCell('Proposal_Versions', r, 'proposal_data'),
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

  private getVersionsGrouped(): Map<string, ProposalVersion[]> {
    const grouped = new Map<string, ProposalVersion[]>();
    for (const r of this.rowsBySheet.get('Proposal_Versions') ?? []) {
      const v = this.toVersion(r);
      const list = grouped.get(v.proposal_id) ?? [];
      list.push(v);
      grouped.set(v.proposal_id, list);
    }
    for (const list of grouped.values()) {
      list.sort((a, b) => b.version_number - a.version_number);
    }
    return grouped;
  }

  getProposals(userId: string): Proposal[] {
    const groupedVersions = this.getVersionsGrouped();
    return (this.rowsBySheet.get('Proposals') ?? [])
      .map((r) => {
        const id = this.getCell('Proposals', r, 'proposal_id');
        const status = (this.getCell('Proposals', r, 'status') as ProposalStatus) || 'draft';
        const versions = groupedVersions.get(id) ?? [];
        const latestVersion = versions[0];
        const currentVersionNumber =
          versions.length > 0
            ? Math.max(...versions.map((v) => v.version_number)) + (status === 'draft' ? 1 : 0)
            : 1;
        const shareToken = this.getCell('Proposals', r, 'share_token').trim() || null;
        const matchingVersion = shareToken
          ? versions.find((v) => v.share_token === shareToken)
          : latestVersion && status !== 'draft'
            ? latestVersion
            : undefined;

        return {
          id,
          user_id: userId,
          title: this.getCell('Proposals', r, 'title'),
          client_name: this.getCell('Proposals', r, 'client_name'),
          client_email: this.getCell('Proposals', r, 'client_email'),
          overview: this.getCell('Proposals', r, 'overview'),
          objectives: parseJson<string[]>(this.getCell('Proposals', r, 'objectives'), []),
          scope_items: parseJson<ScopeItem[]>(this.getCell('Proposals', r, 'scope_of_work'), []),
          deliverables: parseJson<string[]>(this.getCell('Proposals', r, 'deliverables'), []),
          exclusions: parseJson<string[]>(this.getCell('Proposals', r, 'exclusions'), []),
          duration: this.getCell('Proposals', r, 'duration'),
          budget:
            Number(this.getCell('Proposals', r, 'budget').replace(/[^0-9.-]/g, '')) || 0,
          currency: this.getCell('Proposals', r, 'currency') || 'INR',
          payment_terms: this.getCell('Proposals', r, 'payment_terms'),
          additional_terms: this.getCell('Proposals', r, 'additional_terms'),
          status,
          source: (this.getCell('Proposals', r, 'created_by') as ProposalSource) || 'Manual',
          is_demo: DEMO_PROPOSAL_IDS.has(id),
          current_version_number: currentVersionNumber,
          published_version_id: matchingVersion?.id ?? null,
          share_token: shareToken,
          created_at: this.getCell('Proposals', r, 'created_at'),
          updated_at: this.getCell('Proposals', r, 'updated_at'),
        };
      })
      .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
  }

  getProposalById(userId: string, proposalId: string): Proposal | null {
    return this.getProposals(userId).find((p) => p.id === proposalId) ?? null;
  }

  insertProposal(record: Parameters<StorageSession['insertProposal']>[0]): void {
    const vals = [
      record.proposal_id,
      record.title,
      record.client_name,
      record.client_email,
      record.overview,
      JSON.stringify(record.objectives),
      JSON.stringify(record.scope_items),
      JSON.stringify(record.deliverables),
      JSON.stringify(record.exclusions),
      record.duration,
      String(record.budget),
      record.currency,
      record.payment_terms,
      record.additional_terms,
      record.status,
      record.created_by,
      record.share_token ?? '',
      record.created_at,
      record.updated_at,
    ];
    const rows = this.rowsBySheet.get('Proposals') ?? [];
    rows.push({ rowNumber: rows.length + 2, values: vals });
    this.queueRowAppend('Proposals', [
      record.proposal_id,
      record.title,
      record.client_name,
      record.client_email,
      record.overview,
      JSON.stringify(record.objectives),
      JSON.stringify(record.scope_items),
      JSON.stringify(record.deliverables),
      JSON.stringify(record.exclusions),
      record.duration,
      record.budget,
      record.currency,
      record.payment_terms,
      record.additional_terms,
      record.status,
      record.created_by,
      record.share_token ?? '',
      record.created_at,
      record.updated_at,
    ]);
  }

  updateProposalFields(
    proposalId: string,
    updates: Parameters<StorageSession['updateProposalFields']>[1]
  ): boolean {
    const rows = this.rowsBySheet.get('Proposals') ?? [];
    const target = rows.find((r) => this.getCell('Proposals', r, 'proposal_id') === proposalId);
    if (!target) return false;

    const setField = (col: string, val: string | number) => {
      const idx = this.getColIndex('Proposals', col);
      if (idx >= 0) target.values[idx] = String(val);
    };

    if (updates.title !== undefined) setField('title', updates.title);
    if (updates.client_name !== undefined) setField('client_name', updates.client_name);
    if (updates.client_email !== undefined) setField('client_email', updates.client_email);
    if (updates.overview !== undefined) setField('overview', updates.overview);
    if (updates.objectives !== undefined)
      setField('objectives', JSON.stringify(updates.objectives));
    if (updates.scope_items !== undefined)
      setField('scope_of_work', JSON.stringify(updates.scope_items));
    if (updates.deliverables !== undefined)
      setField('deliverables', JSON.stringify(updates.deliverables));
    if (updates.exclusions !== undefined)
      setField('exclusions', JSON.stringify(updates.exclusions));
    if (updates.duration !== undefined) setField('duration', updates.duration);
    if (updates.budget !== undefined) setField('budget', updates.budget);
    if (updates.currency !== undefined) setField('currency', updates.currency);
    if (updates.payment_terms !== undefined) setField('payment_terms', updates.payment_terms);
    if (updates.additional_terms !== undefined)
      setField('additional_terms', updates.additional_terms);
    if (updates.status !== undefined) setField('status', updates.status);
    if (updates.share_token !== undefined) setField('share_token', updates.share_token ?? '');
    if (updates.updated_at !== undefined) setField('updated_at', updates.updated_at);

    this.queueRowUpdate('Proposals', target);
    return true;
  }

  deleteProposal(proposalId: string): boolean {
    const rows = this.rowsBySheet.get('Proposals') ?? [];
    const idx = rows.findIndex((r) => this.getCell('Proposals', r, 'proposal_id') === proposalId);
    if (idx === -1) return false;
    const [removed] = rows.splice(idx, 1);
    this.deletedRows.push({ sheetName: 'Proposals', rowNumber: removed.rowNumber });
    return true;
  }

  getVersionsByProposalId(proposalId: string): ProposalVersion[] {
    return this.getVersionsGrouped().get(proposalId) ?? [];
  }

  findVersionByShareToken(shareToken: string): ProposalVersion | null {
    for (const r of this.rowsBySheet.get('Proposal_Versions') ?? []) {
      const v = this.toVersion(r);
      if (v.share_token === shareToken) return v;
    }
    return null;
  }

  insertVersion(version: ProposalVersion): void {
    const storedData: StoredVersionData = {
      ...version.snapshot,
      share_token: version.share_token,
      status: version.status,
    };
    const vals = [
      version.id,
      version.proposal_id,
      String(version.version_number),
      JSON.stringify(storedData),
      version.published_at,
    ];
    const rows = this.rowsBySheet.get('Proposal_Versions') ?? [];
    rows.push({ rowNumber: rows.length + 2, values: vals });
    this.queueRowAppend('Proposal_Versions', [
      version.id,
      version.proposal_id,
      version.version_number,
      JSON.stringify(storedData),
      version.published_at,
    ]);
  }

  updateVersionStatus(versionId: string, status: ProposalVersionStatus): boolean {
    const rows = this.rowsBySheet.get('Proposal_Versions') ?? [];
    const target = rows.find(
      (r) => this.getCell('Proposal_Versions', r, 'version_id') === versionId
    );
    if (!target) return false;

    const current = this.toVersion(target);
    const storedData: StoredVersionData = {
      ...current.snapshot,
      share_token: current.share_token,
      status,
    };
    const colIdx = this.getColIndex('Proposal_Versions', 'proposal_data');
    target.values[colIdx] = JSON.stringify(storedData);
    this.queueRowUpdate('Proposal_Versions', target);
    return true;
  }

  supersedeAwaitingVersions(proposalId: string): void {
    for (const v of this.getVersionsByProposalId(proposalId)) {
      if (v.status === 'awaiting_approval') {
        this.updateVersionStatus(v.id, 'superseded');
      }
    }
  }

  private toClientResponse(r: SheetRowRecord): ClientResponse {
    const parsed = parseResponderFromFeedback(this.getCell('Client_Responses', r, 'feedback'));
    return {
      id: this.getCell('Client_Responses', r, 'response_id'),
      proposal_id: this.getCell('Client_Responses', r, 'proposal_id'),
      proposal_version_id: this.getCell('Client_Responses', r, 'version_id'),
      decision: this.getCell('Client_Responses', r, 'response') as ClientDecision,
      feedback: parsed.feedback,
      responder_name: parsed.responder_name,
      responded_at: this.getCell('Client_Responses', r, 'responded_at'),
    };
  }

  getResponsesByProposalId(proposalId: string): ClientResponse[] {
    return (this.rowsBySheet.get('Client_Responses') ?? [])
      .map((r) => this.toClientResponse(r))
      .filter((r) => r.proposal_id === proposalId)
      .sort((a, b) => Date.parse(b.responded_at) - Date.parse(a.responded_at));
  }

  findResponseByVersionId(versionId: string): ClientResponse | null {
    for (const r of this.rowsBySheet.get('Client_Responses') ?? []) {
      const resp = this.toClientResponse(r);
      if (resp.proposal_version_id === versionId) return resp;
    }
    return null;
  }

  insertClientResponse(
    params: Parameters<StorageSession['insertClientResponse']>[0]
  ): ClientResponse {
    const storedFeedback = formatResponseFeedbackCell(params.responder_name, params.feedback);
    const vals = [
      params.response_id,
      params.proposal_id,
      params.version_id,
      params.response,
      storedFeedback,
      params.responded_at,
    ];
    const rows = this.rowsBySheet.get('Client_Responses') ?? [];
    rows.push({ rowNumber: rows.length + 2, values: vals });
    this.queueRowAppend('Client_Responses', vals);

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
    for (const r of this.rowsBySheet.get('Proposals') ?? []) {
      titleMap.set(
        this.getCell('Proposals', r, 'proposal_id'),
        this.getCell('Proposals', r, 'title')
      );
    }

    return (this.rowsBySheet.get('Activity_Logs') ?? [])
      .map((r) => {
        const proposalIdRaw = this.getCell('Activity_Logs', r, 'proposal_id').trim();
        const proposalId = proposalIdRaw || null;
        const action = this.getCell('Activity_Logs', r, 'action') as ActivityEventType;
        const description = this.getCell('Activity_Logs', r, 'description');
        const timestamp = this.getCell('Activity_Logs', r, 'timestamp');

        return {
          id: this.getCell('Activity_Logs', r, 'activity_id'),
          user_id: userId,
          proposal_id: proposalId,
          proposal_title: proposalId ? (titleMap.get(proposalId) ?? null) : null,
          event_type: action,
          actor: inferActivityActor(action, description),
          source: inferActivitySource(action),
          summary: description,
          metadata: {},
          created_at: timestamp,
        };
      })
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .slice(0, limit);
  }

  appendActivityLog(entry: Parameters<StorageSession['appendActivityLog']>[0]): void {
    const vals = [
      entry.activity_id ?? crypto.randomUUID(),
      entry.proposal_id ?? '',
      entry.action,
      entry.description,
      entry.timestamp ?? new Date().toISOString(),
    ];
    const rows = this.rowsBySheet.get('Activity_Logs') ?? [];
    rows.push({ rowNumber: rows.length + 2, values: vals });
    this.queueRowAppend('Activity_Logs', vals);
  }

  async commit(
    spreadsheetId: string,
    accessToken: string,
    sheetIdMap: Map<WorksheetName, number>
  ): Promise<void> {
    if (!this.hasMutations()) return;

    // 1. Apply row updates in a single batch
    if (this.updatedRanges.length > 0) {
      await sheetsRequest(`/spreadsheets/${spreadsheetId}/values:batchUpdate`, accessToken, {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'RAW',
          data: this.updatedRanges,
        }),
      });
    }

    // 2. Apply row deletions (descending row index so earlier indices stay valid)
    if (this.deletedRows.length > 0) {
      const sortedDeletes = [...this.deletedRows].sort((a, b) => b.rowNumber - a.rowNumber);
      const requests = sortedDeletes
        .map((del) => {
          const sheetId = sheetIdMap.get(del.sheetName);
          if (sheetId === undefined) return null;
          return {
            deleteDimension: {
              range: {
                sheetId,
                dimension: 'ROWS',
                startIndex: del.rowNumber - 1,
                endIndex: del.rowNumber,
              },
            },
          };
        })
        .filter(Boolean);

      if (requests.length > 0) {
        await sheetsRequest(`/spreadsheets/${spreadsheetId}:batchUpdate`, accessToken, {
          method: 'POST',
          body: JSON.stringify({ requests }),
        });
      }
    }

    // 3. Append newly added rows per worksheet
    for (const [sheetName, rows] of this.appendedRows.entries()) {
      if (rows.length === 0) continue;
      const range = encodeURIComponent(sheetRange(sheetName));
      await sheetsRequest(
        `/spreadsheets/${spreadsheetId}/values/${range}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
        accessToken,
        {
          method: 'POST',
          body: JSON.stringify({ values: rows }),
        }
      );
    }
  }
}

export async function withGoogleSheetsSession<T>(
  fn: (session: StorageSession) => Promise<T> | T
): Promise<T> {
  return withLock(async () => {
    const creds = getGoogleCredentials();
    if (!creds) {
      throw new Error(
        'Google Sheets credentials are not configured (set GOOGLE_SERVICE_ACCOUNT_JSON or GOOGLE_SERVICE_ACCOUNT_EMAIL + GOOGLE_PRIVATE_KEY).'
      );
    }
    const spreadsheetId = getGoogleSpreadsheetId();
    if (!spreadsheetId) {
      throw new Error('GOOGLE_SHEETS_SPREADSHEET_ID or GOOGLE_SHEETS_URL is required.');
    }

    const accessToken = await getAccessToken(creds);
    const sheetIdMap = await ensureWorksheets(spreadsheetId, accessToken);

    const sheetNames = Object.keys(WORKSHEET_SCHEMAS) as WorksheetName[];
    const batchGetRes = await sheetsRequest<{
      valueRanges?: Array<{ range?: string; values?: string[][] }>;
    }>(
      `/spreadsheets/${spreadsheetId}/values:batchGet?${sheetNames
        .map((n) => `ranges=${encodeURIComponent(sheetRange(n))}`)
        .join('&')}`,
      accessToken
    );

    const initialData = new Map<WorksheetName, string[][]>();
    sheetNames.forEach((name, idx) => {
      initialData.set(name, batchGetRes.valueRanges?.[idx]?.values ?? []);
    });

    const session = new GoogleSheetsSession(initialData);
    const result = await fn(session);
    await session.commit(spreadsheetId, accessToken, sheetIdMap);
    return result;
  });
}

export async function verifyGoogleSheetsReadable(): Promise<{
  storage: 'google_sheets';
  spreadsheetId: string;
  worksheets: string[];
}> {
  return withLock(async () => {
    const creds = getGoogleCredentials();
    if (!creds) {
      throw new Error('Google Sheets service account credentials are not configured.');
    }
    const spreadsheetId = getGoogleSpreadsheetId();
    const accessToken = await getAccessToken(creds);
    const sheetIdMap = await ensureWorksheets(spreadsheetId, accessToken);
    return {
      storage: 'google_sheets',
      spreadsheetId,
      worksheets: Array.from(sheetIdMap.keys()),
    };
  });
}
