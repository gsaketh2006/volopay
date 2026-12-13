import { TEST_DATA_DIR } from './setupTestEnv.js';
import { existsSync, rmSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createApp } from '../src/server/app.js';
import { config } from '../src/server/config.js';
import { getWorkspaceOwner } from '../src/server/services/authService.js';
import { createProposal, listProposals } from '../src/server/services/proposalService.js';
import { getExcelPaths } from '../src/server/storage/excelStore.js';
import { WORKSHEET_SCHEMAS } from '../src/server/storage/index.js';
import { initializeDatabase } from '../src/server/storage/init.js';

before(() => {
  rmSync(TEST_DATA_DIR, { recursive: true, force: true });
});

after(() => {
  rmSync(TEST_DATA_DIR, { recursive: true, force: true });
});

describe('Excel Storage Reliability, Concurrency, Formula Safety & Restart Persistence', () => {
  it('creates exact worksheet schemas, prevents formula injection, and retains records across server restarts', async () => {
    // Boot #1
    await initializeDatabase();
    const server1 = createApp().listen(0);
    await new Promise<void>((resolve) => server1.once('listening', resolve));
    const addr1 = server1.address();
    assert(addr1 && typeof addr1 === 'object');
    const baseUrl1 = `http://127.0.0.1:${addr1.port}`;

    // Verify exact worksheet names and columns in database.xlsx
    const { dbPath, backupPath } = getExcelPaths();
    assert.equal(existsSync(dbPath), true);

    const wbCheck = new ExcelJS.Workbook();
    await wbCheck.xlsx.readFile(dbPath);
    for (const [sheetName, expectedCols] of Object.entries(WORKSHEET_SCHEMAS)) {
      const sheet = wbCheck.getWorksheet(sheetName);
      assert.ok(sheet, `Missing worksheet ${sheetName}`);
      const actualHeaders: string[] = [];
      sheet.getRow(1).eachCell((cell) => {
        actualHeaders.push(String(cell.value));
      });
      assert.deepEqual(actualHeaders, [...expectedCols]);
    }

    // Create a proposal containing Excel formula-like strings via MCP
    const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl1}/mcp`), {
      requestInit: {
        headers: { Authorization: `Bearer ${config.mcpAccessToken}` },
      },
    });
    const mcpClient = new Client({ name: 'persist-check', version: '1.0.0' });
    await mcpClient.connect(transport);

    const formulaTitle = "=CMD|'/C calc'!A0";
    const createRes = await mcpClient.callTool({
      name: 'create_proposal',
      arguments: {
        title: formulaTitle,
        client_name: '+Persist Corp',
        overview: 'Verify Excel formula neutralization and restart persistence.',
        objectives: ['Survive restart safely'],
        scope_items: [{ title: 'Excel Persistence', description: 'Atomic write with backup' }],
        deliverables: ['Verified Excel workbook'],
        duration: '10 days',
        budget: 25000,
        currency: 'INR',
        payment_terms: '100% upon delivery',
      },
    });
    const created = JSON.parse((createRes.content[0] as { type: string; text: string }).text);
    assert.ok(created.proposal_id);
    await transport.close();

    // Backup workbook should now exist after mutation
    assert.equal(existsSync(backupPath), true);

    // Inspect raw cell value inside database.xlsx to verify formula neutralization
    const wbAfterCreate = new ExcelJS.Workbook();
    await wbAfterCreate.xlsx.readFile(dbPath);
    const sheetAfter = wbAfterCreate.getWorksheet('Proposals')!;
    let storedRawTitle = '';
    let storedRawClient = '';
    sheetAfter.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      if (String(row.getCell(1).value) === created.proposal_id) {
        storedRawTitle = String(row.getCell(2).value);
        storedRawClient = String(row.getCell(3).value);
      }
    });
    assert.equal(storedRawTitle, `'${formulaTitle}`);
    assert.equal(storedRawClient, "'+Persist Corp");

    // Full shutdown
    await new Promise<void>((resolve) => server1.close(() => resolve()));

    // Boot #2 on same DATA_DIR (must not overwrite existing records)
    await initializeDatabase();
    const server2 = createApp().listen(0);
    await new Promise<void>((resolve) => server2.once('listening', resolve));
    const addr2 = server2.address();
    assert(addr2 && typeof addr2 === 'object');
    const baseUrl2 = `http://127.0.0.1:${addr2.port}`;

    const loginRes = await fetch(`${baseUrl2}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: config.demoUserEmail,
        password: config.demoUserPassword,
      }),
    });
    assert.equal(loginRes.status, 200);
    const cookie = loginRes.headers.get('set-cookie')!.split(';')[0];

    const listRes = await fetch(`${baseUrl2}/api/proposals?search=Persist`, {
      headers: { Cookie: cookie },
    });
    assert.equal(listRes.status, 200);
    const listJson = await listRes.json();
    const restored = listJson.proposals.find((p: { id: string }) => p.id === created.proposal_id);
    assert.ok(restored, 'Proposal must persist after server restart');
    assert.equal(restored.title, formulaTitle, 'Round-trip read should return original text');
    assert.equal(restored.client_name, '+Persist Corp');

    await new Promise<void>((resolve) => server2.close(() => resolve()));
  });

  it('handles 12 simultaneous write requests without corrupting database.xlsx', async () => {
    const owner = await getWorkspaceOwner();
    const writes = Array.from({ length: 12 }, (_, idx) =>
      createProposal(
        owner.id,
        {
          title: `Concurrent Write Proposal #${idx + 1}`,
          client_name: `Concurrent Client ${idx + 1}`,
          client_email: '',
          overview: `Simultaneous write test payload number ${idx + 1} to validate mutex queue.`,
          objectives: [`Objective ${idx + 1}`],
          scope_items: [{ title: `Workstream ${idx + 1}`, description: 'Concurrent test item' }],
          deliverables: [`Deliverable ${idx + 1}`],
          exclusions: [],
          duration: '7 days',
          budget: 10000 + idx * 500,
          currency: 'INR',
          payment_terms: '50% upfront, 50% on delivery',
          additional_terms: '',
        },
        { source: idx % 2 === 0 ? 'Claude' : 'Manual' }
      )
    );

    const createdList = await Promise.all(writes);
    assert.equal(createdList.length, 12);

    const allProposals = await listProposals(owner.id, { search: 'Concurrent Write Proposal' });
    assert.equal(allProposals.length, 12);

    // Confirm workbook is valid and readable directly by ExcelJS
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(getExcelPaths().dbPath);
    const proposalsSheet = wb.getWorksheet('Proposals');
    assert.ok(proposalsSheet && proposalsSheet.rowCount >= 13);
  });
});
