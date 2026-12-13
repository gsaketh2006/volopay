import { TEST_DATA_DIR } from './setupTestEnv.js';
import { rmSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import ExcelJS from 'exceljs';
import { createApp } from '../src/server/app.js';
import { getExcelPaths } from '../src/server/storage/excelStore.js';
import { initializeDatabase } from '../src/server/storage/init.js';
import { getWorkspaceOwner } from '../src/server/services/authService.js';
import { publishProposal } from '../src/server/services/proposalService.js';

let server: http.Server;
let baseUrl = '';

before(async () => {
  rmSync(TEST_DATA_DIR, { recursive: true, force: true });
  await initializeDatabase();
  const app = createApp();
  server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const addr = server.address();
  assert(addr && typeof addr === 'object');
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  rmSync(TEST_DATA_DIR, { recursive: true, force: true });
});

describe('ScopeDesk Genuine MCP Server (/mcp) with Excel Storage', () => {
  it('rejects unauthenticated and invalid-token MCP requests with 401', async () => {
    const noAuthRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' }),
    });
    assert.equal(noAuthRes.status, 401);

    const badAuthRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer wrong-token',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' }),
    });
    assert.equal(badAuthRes.status, 401);
  });

  it('initializes, discovers tools, creates Sunrise Dental Clinic draft inside database.xlsx, lists, gets, and updates via official MCP client', async () => {
    const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
      requestInit: {
        headers: {
          Authorization: `Bearer ${process.env.MCP_ACCESS_TOKEN}`,
        },
      },
    });

    const client = new Client({
      name: 'scopedesk-test-client',
      version: '1.0.0',
    });

    await client.connect(transport);

    const toolsResult = await client.listTools();
    const toolNames = toolsResult.tools.map((t) => t.name).sort();
    assert.deepEqual(toolNames, [
      'create_proposal',
      'get_proposal',
      'list_proposals',
      'update_proposal',
    ]);

    const createResult = await client.callTool({
      name: 'create_proposal',
      arguments: {
        title: 'Appointment Booking Application for Sunrise Dental Clinic',
        client_name: 'Sunrise Dental Clinic',
        client_email: 'frontdesk@sunrisedental.example',
        overview:
          'Build a web-based patient appointment booking application with an administrative scheduling dashboard and automated patient reminders.',
        objectives: [
          'Reduce manual phone scheduling workload for clinic reception staff',
          'Minimize missed appointments through timely patient notifications',
          'Provide clear daily and weekly chair visibility for dentists',
        ],
        scope_items: [
          {
            title: 'Patient Appointment Booking',
            description: 'Slot selection by dentist/service, intake form, and instant confirmation.',
          },
          {
            title: 'Admin Dashboard',
            description: 'Calendar management, status updates, and clinic availability controls.',
          },
          {
            title: 'Patient Notifications',
            description: 'Automated booking confirmations and appointment reminders.',
          },
        ],
        deliverables: [
          'Patient appointment booking portal',
          'Clinic admin scheduling dashboard',
          'Automated patient notification workflows',
        ],
        exclusions: [
          'Electronic health record (EHR) or insurance billing integration',
          'Native iOS and Android store apps',
        ],
        duration: '30 days',
        budget: 45000,
        currency: 'INR',
        payment_terms: '50% on kickoff, 50% on production handover',
      },
    });

    assert.notEqual(createResult.isError, true);
    const createdText = (createResult.content[0] as { type: string; text: string }).text;
    const createdJson = JSON.parse(createdText);
    assert.equal(createdJson.success, true);
    assert.equal(createdJson.status, 'draft');
    assert.equal(createdJson.source, 'Claude');
    assert.ok(createdJson.proposal_id);
    assert.ok(createdJson.direct_link.includes(createdJson.proposal_id));

    // Verify directly inside database.xlsx
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(getExcelPaths().dbPath);
    const proposalsSheet = wb.getWorksheet('Proposals');
    assert.ok(proposalsSheet);
    let foundRow = false;
    proposalsSheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      if (String(row.getCell(1).value) === createdJson.proposal_id) {
        foundRow = true;
        assert.equal(String(row.getCell(3).value), 'Sunrise Dental Clinic');
        assert.equal(Number(row.getCell(11).value), 45000);
        assert.equal(String(row.getCell(15).value), 'draft');
        assert.equal(String(row.getCell(16).value), 'Claude');
      }
    });
    assert.equal(foundRow, true, 'MCP-created proposal must exist in database.xlsx Proposals sheet');

    const listResult = await client.callTool({
      name: 'list_proposals',
      arguments: { status: 'draft' },
    });
    const listJson = JSON.parse((listResult.content[0] as { type: string; text: string }).text);
    assert.ok(listJson.proposals.some((p: { id: string }) => p.id === createdJson.proposal_id));

    const getResult = await client.callTool({
      name: 'get_proposal',
      arguments: { proposal_id: createdJson.proposal_id },
    });
    const getJson = JSON.parse((getResult.content[0] as { type: string; text: string }).text);
    assert.equal(getJson.client_name, 'Sunrise Dental Clinic');
    assert.equal(getJson.budget, 45000);

    const updateResult = await client.callTool({
      name: 'update_proposal',
      arguments: {
        proposal_id: createdJson.proposal_id,
        budget: 48000,
        additional_terms: 'Includes 14-day post-launch support.',
      },
    });
    assert.notEqual(updateResult.isError, true);

    const getAfterUpdate = await client.callTool({
      name: 'get_proposal',
      arguments: { proposal_id: createdJson.proposal_id },
    });
    const updatedJson = JSON.parse(
      (getAfterUpdate.content[0] as { type: string; text: string }).text
    );
    assert.equal(updatedJson.budget, 48000);
    assert.equal(updatedJson.additional_terms, 'Includes 14-day post-launch support.');

    // Once published by a human, Claude cannot mutate the published proposal
    const owner = await getWorkspaceOwner();
    await publishProposal(owner.id, createdJson.proposal_id, owner.name, owner.workspace_name);

    const blockedUpdate = await client.callTool({
      name: 'update_proposal',
      arguments: {
        proposal_id: createdJson.proposal_id,
        budget: 1000,
      },
    });
    assert.equal(blockedUpdate.isError, true);

    await transport.close();
  });

  it('supports X-ScopeDesk-Token custom header authentication', async () => {
    const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
      requestInit: {
        headers: {
          'X-ScopeDesk-Token': process.env.MCP_ACCESS_TOKEN!,
        },
      },
    });
    const client = new Client({ name: 'custom-header-test', version: '1.0.0' });
    await client.connect(transport);
    const tools = await client.listTools();
    assert.equal(tools.tools.length, 4);
    await transport.close();
  });

  it('works in stateless Vercel serverless mode (MCP_STATELESS=true)', async () => {
    const prev = process.env.MCP_STATELESS;
    process.env.MCP_STATELESS = 'true';
    try {
      const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
        requestInit: {
          headers: {
            Authorization: `Bearer ${process.env.MCP_ACCESS_TOKEN}`,
          },
        },
      });
      const client = new Client({ name: 'stateless-vercel-test', version: '1.0.0' });
      await client.connect(transport);
      const tools = await client.listTools();
      assert.equal(tools.tools.length, 4);
      const listRes = await client.callTool({ name: 'list_proposals', arguments: {} });
      assert.notEqual(listRes.isError, true);
      await transport.close();
    } finally {
      if (prev === undefined) delete process.env.MCP_STATELESS;
      else process.env.MCP_STATELESS = prev;
    }
  });
});
