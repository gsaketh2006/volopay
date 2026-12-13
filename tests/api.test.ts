import { TEST_DATA_DIR } from './setupTestEnv.js';
import { rmSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/server/app.js';
import { initializeDatabase } from '../src/server/storage/init.js';
import { config } from '../src/server/config.js';

let server: http.Server;
let baseUrl = '';
let sessionCookie = '';

async function apiFetch(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (sessionCookie && !headers.has('Cookie')) {
    headers.set('Cookie', sessionCookie);
  }
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(`${baseUrl}${path}`, { ...init, headers });
}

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

describe('ScopeDesk REST API, Publishing & Client Approval Workflow (Excel Storage)', () => {
  it('returns healthy status from /health and does not expose database.xlsx publicly', async () => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.status, 'ok');
    assert.equal(data.storage, 'excel');
    assert.deepEqual(data.worksheets, [
      'Users',
      'Proposals',
      'Proposal_Versions',
      'Client_Responses',
      'Activity_Logs',
    ]);

    const excelPublicRes = await fetch(`${baseUrl}/database.xlsx`);
    assert.equal(excelPublicRes.status, 404);
    const dataDirPublicRes = await fetch(`${baseUrl}/data/database.xlsx`);
    assert.equal(dataDirPublicRes.status, 404);
  });

  it('rejects unauthenticated access to protected endpoints', async () => {
    const res = await fetch(`${baseUrl}/api/proposals`);
    assert.equal(res.status, 401);

    const dashRes = await fetch(`${baseUrl}/api/dashboard`);
    assert.equal(dashRes.status, 401);
  });

  it('logs in reviewer with valid credentials and rejects invalid credentials', async () => {
    const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: config.demoUserEmail,
        password: 'wrong-password',
      }),
    });
    assert.equal(badLogin.status, 401);

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: config.demoUserEmail,
        password: config.demoUserPassword,
      }),
    });
    assert.equal(loginRes.status, 200);
    const setCookie = loginRes.headers.get('set-cookie');
    assert.ok(setCookie);
    sessionCookie = setCookie.split(';')[0];

    const meRes = await apiFetch('/api/auth/me');
    assert.equal(meRes.status, 200);
    const meJson = await meRes.json();
    assert.equal(meJson.user.email, config.demoUserEmail);
  });

  it('supports manual creation, validation errors, editing, publishing, client approval, revision lock, and change requests', async () => {
    // Validation error check
    const invalidRes = await apiFetch('/api/proposals', {
      method: 'POST',
      body: JSON.stringify({ title: 'Hi', budget: -50 }),
    });
    assert.equal(invalidRes.status, 400);

    // Create manual draft
    const createRes = await apiFetch('/api/proposals', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Custom Inventory Sync Integration',
        client_name: 'Verma Hardware Co.',
        client_email: 'tech@vermahardware.example',
        overview: 'Build a reliable nightly and webhook-driven inventory sync between POS and web catalog.',
        objectives: ['Eliminate overselling during peak weekends'],
        scope_items: [
          { title: 'Sync Worker', description: 'Idempotent webhook consumer and reconciliation job.' },
        ],
        deliverables: ['Node.js sync service', 'Admin reconciliation log view'],
        exclusions: ['POS hardware replacement'],
        duration: '2 weeks',
        budget: 32000,
        currency: 'INR',
        payment_terms: '50% upfront, 50% on UAT approval',
        additional_terms: 'Standard 14-day bug fix window.',
      }),
    });
    assert.equal(createRes.status, 201);
    const { proposal } = await createRes.json();
    assert.equal(proposal.status, 'draft');
    assert.equal(proposal.source, 'Manual');
    assert.equal(proposal.is_demo, false);

    // Edit draft
    const patchRes = await apiFetch(`/api/proposals/${proposal.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ budget: 35000 }),
    });
    assert.equal(patchRes.status, 200);
    const patched = await patchRes.json();
    assert.equal(patched.proposal.budget, 35000);

    // Publish draft
    const pubRes = await apiFetch(`/api/proposals/${proposal.id}/publish`, {
      method: 'POST',
    });
    assert.equal(pubRes.status, 200);
    const pubData = await pubRes.json();
    const shareToken = pubData.version.share_token;
    assert.ok(shareToken && shareToken.length >= 20);
    assert.equal(pubData.proposal.status, 'awaiting_approval');

    // Deleting published proposal must fail
    const delPublished = await apiFetch(`/api/proposals/${proposal.id}`, {
      method: 'DELETE',
    });
    assert.equal(delPublished.status, 409);

    // Silent editing while awaiting_approval must fail
    const editPublished = await apiFetch(`/api/proposals/${proposal.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ budget: 99999 }),
    });
    assert.equal(editPublished.status, 409);

    // Public client view works WITHOUT auth cookie
    const invalidPublic = await fetch(`${baseUrl}/api/public/proposals/nonexistent-token-123`);
    assert.equal(invalidPublic.status, 404);

    const publicViewRes = await fetch(`${baseUrl}/api/public/proposals/${shareToken}`);
    assert.equal(publicViewRes.status, 200);
    const publicView = await publicViewRes.json();
    assert.equal(publicView.proposal.snapshot.budget, 35000);

    // Client requests changes (must require feedback)
    const emptyFeedback = await fetch(`${baseUrl}/api/public/proposals/${shareToken}/respond`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'changes_requested', feedback: '' }),
    });
    assert.equal(emptyFeedback.status, 400);

    const changeReqRes = await fetch(`${baseUrl}/api/public/proposals/${shareToken}/respond`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        decision: 'changes_requested',
        feedback: 'Please include POS SKU mapping documentation.',
        responder_name: 'Amit Verma',
      }),
    });
    assert.equal(changeReqRes.status, 201);

    // Duplicate/contradictory response on same published version must be rejected
    const dupRes = await fetch(`${baseUrl}/api/public/proposals/${shareToken}/respond`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'approved', responder_name: 'Amit Verma' }),
    });
    assert.equal(dupRes.status, 409);

    // Freelancer updates proposal after changes_requested and republishes v2
    const updateV2 = await apiFetch(`/api/proposals/${proposal.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        deliverables: ['Node.js sync service', 'Admin reconciliation log view', 'POS SKU mapping guide'],
      }),
    });
    assert.equal(updateV2.status, 200);

    const pubV2Res = await apiFetch(`/api/proposals/${proposal.id}/publish`, {
      method: 'POST',
    });
    assert.equal(pubV2Res.status, 200);
    const pubV2 = await pubV2Res.json();
    assert.equal(pubV2.version.version_number, 2);
    const tokenV2 = pubV2.version.share_token;
    assert.notEqual(tokenV2, shareToken);

    // Client approves v2 without login
    const approveV2 = await fetch(`${baseUrl}/api/public/proposals/${tokenV2}/respond`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        decision: 'approved',
        feedback: 'Approved with SKU mapping guide included.',
        responder_name: 'Amit Verma',
      }),
    });
    assert.equal(approveV2.status, 201);

    // Approved proposal cannot be silently edited
    const editApproved = await apiFetch(`/api/proposals/${proposal.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ budget: 10000 }),
    });
    assert.equal(editApproved.status, 409);

    // Dashboard reflects updated totals (185000 demo + 35000 newly approved = 220000 INR)
    const dashRes = await apiFetch('/api/dashboard');
    assert.equal(dashRes.status, 200);
    const dash = await dashRes.json();
    assert.equal(dash.counts.approved, 2);
    const inrTotal = dash.approved_totals_by_currency.find(
      (c: { currency: string }) => c.currency === 'INR'
    );
    assert.equal(inrTotal.total, 220000);

    // Creating a new revision unlocks editing as v3 draft while v2 approved snapshot stays immutable
    const revRes = await apiFetch(`/api/proposals/${proposal.id}/revise`, { method: 'POST' });
    assert.equal(revRes.status, 200);
    const revJson = await revRes.json();
    assert.equal(revJson.proposal.status, 'draft');
    assert.equal(revJson.proposal.current_version_number, 3);

    // Draft deletion works
    const draftToDeleteRes = await apiFetch('/api/proposals', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Temporary Draft Proposal',
        client_name: 'Temp Client',
        overview: 'Temporary draft to verify delete functionality.',
        objectives: ['Verify delete'],
        scope_items: [{ title: 'Item 1', description: '' }],
        deliverables: ['Deliverable 1'],
        duration: '1 week',
        budget: 5000,
        currency: 'INR',
        payment_terms: '100% on completion',
      }),
    });
    const draftToDelete = (await draftToDeleteRes.json()).proposal;
    const delRes = await apiFetch(`/api/proposals/${draftToDelete.id}`, { method: 'DELETE' });
    assert.equal(delRes.status, 200);
  });
});
