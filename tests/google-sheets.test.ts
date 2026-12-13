import crypto from 'node:crypto';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

const SPREADSHEET_ID = '10RoDA9no3hj2Naf0WajN7yIvbl1DoD8Beg3XiZewrNQ';

// Start a local HTTP server implementing Google OAuth + Google Sheets v4 endpoints
const sheets = new Map<string, { sheetId: number; rows: string[][] }>();
let nextSheetId = 1;
let mockGoogleServer: http.Server;
let mockGoogleBaseUrl = '';

function parseRange(rangeStr: string): { title: string; startRow?: number; endRow?: number } {
  const decoded = decodeURIComponent(rangeStr);
  const [title, cellPart] = decoded.split('!');
  if (!cellPart) return { title };
  const rowMatch = cellPart.match(/[A-Z]+(\d+):[A-Z]+(\d+)/);
  if (rowMatch) {
    return {
      title,
      startRow: Number(rowMatch[1]),
      endRow: Number(rowMatch[2]),
    };
  }
  return { title };
}

function readJsonBody(req: http.IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      resolve(text ? JSON.parse(text) : {});
    });
    req.on('error', reject);
  });
}

function readTextBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

let appServer: http.Server;
let appBaseUrl = '';

before(async () => {
  mockGoogleServer = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');

    if (req.method === 'POST' && url.pathname === '/oauth/token') {
      const formBody = new URLSearchParams(await readTextBody(req));
      const assertion = formBody.get('assertion') ?? '';
      const [headerB64, payloadB64, sigB64] = assertion.split('.');
      const verifier = crypto.createVerify('RSA-SHA256');
      verifier.update(`${headerB64}.${payloadB64}`);
      verifier.end();
      const validSig = verifier.verify(publicKey, Buffer.from(sigB64, 'base64url'));
      if (!validSig) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'invalid_grant' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ access_token: 'mock-google-access-token', expires_in: 3600 }));
      return;
    }

    if (req.headers.authorization !== 'Bearer mock-google-access-token') {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'unauthorized' }));
      return;
    }

    const basePrefix = `/v4/spreadsheets/${SPREADSHEET_ID}`;
    if (req.method === 'GET' && url.pathname === basePrefix) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          sheets: Array.from(sheets.entries()).map(([title, s]) => ({
            properties: { sheetId: s.sheetId, title },
          })),
        })
      );
      return;
    }

    if (req.method === 'POST' && url.pathname === `${basePrefix}:batchUpdate`) {
      const body = (await readJsonBody(req)) as {
        requests?: Array<{
          addSheet?: { properties?: { title: string } };
          deleteDimension?: { range: { sheetId: number; startIndex: number; endIndex: number } };
        }>;
      };
      const replies: unknown[] = [];
      for (const r of body.requests ?? []) {
        if (r.addSheet?.properties?.title) {
          const title = r.addSheet.properties.title;
          const sheetId = nextSheetId++;
          sheets.set(title, { sheetId, rows: [] });
          replies.push({ addSheet: { properties: { sheetId, title } } });
        } else if (r.deleteDimension) {
          const { sheetId, startIndex, endIndex } = r.deleteDimension.range;
          for (const s of sheets.values()) {
            if (s.sheetId === sheetId) {
              s.rows.splice(startIndex, endIndex - startIndex);
            }
          }
          replies.push({});
        }
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ replies }));
      return;
    }

    if (req.method === 'GET' && url.pathname === `${basePrefix}/values:batchGet`) {
      const ranges = url.searchParams.getAll('ranges');
      const valueRanges = ranges.map((r) => {
        const parsed = parseRange(r);
        const sheet = sheets.get(parsed.title);
        if (!sheet) return { range: r, values: [] };
        if (parsed.startRow && parsed.endRow) {
          return {
            range: r,
            values: sheet.rows.slice(parsed.startRow - 1, parsed.endRow),
          };
        }
        return { range: r, values: sheet.rows };
      });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ valueRanges }));
      return;
    }

    if (req.method === 'POST' && url.pathname === `${basePrefix}/values:batchUpdate`) {
      const body = (await readJsonBody(req)) as {
        valueInputOption?: string;
        data?: Array<{ range: string; values: Array<Array<string | number>> }>;
      };
      assert.equal(body.valueInputOption, 'RAW');
      for (const item of body.data ?? []) {
        const parsed = parseRange(item.range);
        const sheet = sheets.get(parsed.title);
        if (sheet && parsed.startRow) {
          while (sheet.rows.length < parsed.startRow) {
            sheet.rows.push([]);
          }
          sheet.rows[parsed.startRow - 1] = item.values[0].map((v) => String(v ?? ''));
        }
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ totalUpdatedRows: body.data?.length ?? 0 }));
      return;
    }

    if (req.method === 'POST' && url.pathname.startsWith(`${basePrefix}/values/`) && url.pathname.endsWith(':append')) {
      const encodedRange = url.pathname.slice(`${basePrefix}/values/`.length, -':append'.length);
      const parsed = parseRange(encodedRange);
      const sheet = sheets.get(parsed.title);
      const body = (await readJsonBody(req)) as { values?: Array<Array<string | number>> };
      if (sheet) {
        for (const row of body.values ?? []) {
          sheet.rows.push(row.map((v) => String(v ?? '')));
        }
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ updates: { updatedRows: body.values?.length ?? 0 } }));
      return;
    }

    res.writeHead(404);
    res.end('Not found');
  });

  mockGoogleServer.listen(0);
  await new Promise<void>((resolve) => mockGoogleServer.once('listening', resolve));
  const addr = mockGoogleServer.address();
  assert(addr && typeof addr === 'object');
  mockGoogleBaseUrl = `http://127.0.0.1:${addr.port}`;

  process.env.NODE_ENV = 'test';
  process.env.STORAGE_DRIVER = 'google_sheets';
  process.env.GOOGLE_SHEETS_URL =
    'https://docs.google.com/spreadsheets/d/10RoDA9no3hj2Naf0WajN7yIvbl1DoD8Beg3XiZewrNQ/edit?usp=sharing';
  process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = 'scopedesk-test@example.iam.gserviceaccount.com';
  process.env.GOOGLE_PRIVATE_KEY = privateKey;
  process.env.GOOGLE_OAUTH_TOKEN_URL = `${mockGoogleBaseUrl}/oauth/token`;
  process.env.GOOGLE_SHEETS_API_BASE_URL = `${mockGoogleBaseUrl}/v4`;
  process.env.SESSION_SECRET = 'google-sheets-test-session-secret';
  process.env.MCP_ACCESS_TOKEN = 'google-sheets-test-mcp-token';

  const { initializeDatabase } = await import('../src/server/storage/init.js');
  const { createApp } = await import('../src/server/app.js');
  const { resetGoogleSheetsCache } = await import('../src/server/storage/googleSheetsStore.js');

  resetGoogleSheetsCache();
  await initializeDatabase();

  appServer = createApp().listen(0);
  await new Promise<void>((resolve) => appServer.once('listening', resolve));
  const appAddr = appServer.address();
  assert(appAddr && typeof appAddr === 'object');
  appBaseUrl = `http://127.0.0.1:${appAddr.port}`;
});

after(async () => {
  if (appServer) {
    await new Promise<void>((resolve) => appServer.close(() => resolve()));
  }
  if (mockGoogleServer) {
    await new Promise<void>((resolve) => mockGoogleServer.close(() => resolve()));
  }
});

describe('Google Sheets Database Integration (10RoDA9no3hj2Naf0WajN7yIvbl1DoD8Beg3XiZewrNQ)', () => {
  it('auto-creates all 5 tabs and reports google_sheets on /health', async () => {
    const res = await fetch(`${appBaseUrl}/health`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.storage, 'google_sheets');
    assert.equal(data.spreadsheet_id, SPREADSHEET_ID);
    assert.deepEqual(data.worksheets, [
      'Users',
      'Proposals',
      'Proposal_Versions',
      'Client_Responses',
      'Activity_Logs',
    ]);

    assert.equal(sheets.get('Users')?.rows[0][0], 'user_id');
    assert.equal(sheets.get('Proposals')?.rows.length, 4); // header + 3 demo rows
  });

  it('runs MCP create_proposal, REST edit, publish, client approval, and draft deletion directly against Google Sheets', async () => {
    const { config } = await import('../src/server/config.js');

    // MCP create_proposal
    const transport = new StreamableHTTPClientTransport(new URL(`${appBaseUrl}/mcp`), {
      requestInit: {
        headers: { Authorization: `Bearer ${config.mcpAccessToken}` },
      },
    });
    const client = new Client({ name: 'gsheets-mcp-test', version: '1.0.0' });
    await client.connect(transport);

    const mcpRes = await client.callTool({
      name: 'create_proposal',
      arguments: {
        title: 'Patient Appointment Booking Application',
        client_name: 'Sunrise Dental Clinic',
        overview: 'Web booking system with admin calendar and patient notifications.',
        objectives: ['Automate booking'],
        scope_items: [{ title: 'Booking UI', description: 'Dentist slot picker' }],
        deliverables: ['Booking portal', 'Admin dashboard'],
        exclusions: ['EHR sync'],
        duration: '30 days',
        budget: 45000,
        currency: 'INR',
        payment_terms: '50% upfront, 50% on delivery',
      },
    });
    const created = JSON.parse((mcpRes.content[0] as { type: string; text: string }).text);
    assert.equal(created.success, true);
    await transport.close();

    // Verify new row appended to Google Sheet Proposals tab
    assert.equal(sheets.get('Proposals')?.rows.length, 5);

    // Login via REST
    const loginRes = await fetch(`${appBaseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: config.demoUserEmail,
        password: config.demoUserPassword,
      }),
    });
    assert.equal(loginRes.status, 200);
    const cookie = loginRes.headers.get('set-cookie')!.split(';')[0];

    // Edit budget to 49500
    const patchRes = await fetch(`${appBaseUrl}/api/proposals/${created.proposal_id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ budget: 49500 }),
    });
    assert.equal(patchRes.status, 200);

    // Publish
    const pubRes = await fetch(`${appBaseUrl}/api/proposals/${created.proposal_id}/publish`, {
      method: 'POST',
      headers: { Cookie: cookie },
    });
    assert.equal(pubRes.status, 200);
    const pubData = await pubRes.json();
    const shareToken = pubData.version.share_token;

    // Client approval without login
    const approveRes = await fetch(`${appBaseUrl}/api/public/proposals/${shareToken}/respond`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        decision: 'approved',
        feedback: 'Approved for kickoff.',
        responder_name: 'Dr. Ananya Rao',
      }),
    });
    assert.equal(approveRes.status, 201);

    // Verify Google Sheet dashboard reflects updated approved total (185000 + 49500 = 234500)
    const dashRes = await fetch(`${appBaseUrl}/api/dashboard`, {
      headers: { Cookie: cookie },
    });
    const dash = await dashRes.json();
    assert.equal(dash.counts.approved, 2);
    assert.equal(dash.approved_totals_by_currency[0].total, 234500);

    // Create and delete a draft row (tests deleteDimension in Google Sheets)
    const tempDraftRes = await fetch(`${appBaseUrl}/api/proposals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        title: 'Temp Delete Check',
        client_name: 'Temp Co',
        overview: 'Verify Google Sheets deleteDimension removes draft row.',
        objectives: ['Test delete'],
        scope_items: [{ title: 'Item', description: '' }],
        deliverables: ['Del'],
        duration: '5 days',
        budget: 1000,
        currency: 'INR',
        payment_terms: '100% upfront',
      }),
    });
    const tempDraft = (await tempDraftRes.json()).proposal;
    assert.equal(sheets.get('Proposals')?.rows.length, 6);

    const delRes = await fetch(`${appBaseUrl}/api/proposals/${tempDraft.id}`, {
      method: 'DELETE',
      headers: { Cookie: cookie },
    });
    assert.equal(delRes.status, 200);
    assert.equal(sheets.get('Proposals')?.rows.length, 5);
  });
});
