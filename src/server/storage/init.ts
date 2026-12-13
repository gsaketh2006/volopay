import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';
import { hashPassword } from '../services/authService.js';
import { DEMO_PROPOSAL_IDS, withStorageSession } from './index.js';

export async function initializeDatabase(): Promise<{ userId: string }> {
  return withStorageSession((session) => {
    const users = session.getUsers();
    const existingUser = users.find((u) => u.email === config.demoUserEmail);
    const passwordHash = hashPassword(config.demoUserPassword);

    const userId = existingUser ? existingUser.user_id : crypto.randomUUID();
    session.upsertUser({
      user_id: userId,
      name: config.demoUserName,
      email: config.demoUserEmail,
      password_hash: passwordHash,
      created_at: existingUser?.created_at || new Date().toISOString(),
    });

    const existingProposals = session.getProposals(userId);
    if (existingProposals.length > 0) {
      return { userId };
    }

    const now = Date.now();
    const hoursAgo = (h: number) => new Date(now - h * 3600 * 1000).toISOString();
    const [p1Id, p2Id, p3Id] = Array.from(DEMO_PROPOSAL_IDS);

    // 1. Approved demo proposal
    const p1VersionId = crypto.randomUUID();
    const p1Token = 'demo-meridian-logistics-portal-v1';
    const p1Snapshot = {
      title: 'B2B Client Onboarding & Shipment Tracking Portal',
      client_name: 'Meridian Freight Solutions',
      client_email: 'operations@meridianfreight.example',
      overview:
        'Design and implement a self-service B2B onboarding portal and live shipment milestone dashboard for enterprise freight accounts.',
      objectives: [
        'Reduce manual account onboarding turnaround from 5 business days to under 24 hours',
        'Provide real-time shipment status milestones without requiring phone or email follow-ups',
        'Standardize KYC document collection and compliance verification',
      ],
      scope_items: [
        {
          title: 'Client Onboarding Workflow',
          description: 'Multi-step company profile, GST/tax details, and secure document upload flow.',
        },
        {
          title: 'Shipment Milestone Tracker',
          description: 'Searchable table and timeline view synced with existing dispatch webhooks.',
        },
        {
          title: 'Operations Admin Queue',
          description: 'Internal review dashboard for approving or flagging submitted onboarding packets.',
        },
      ],
      deliverables: [
        'Interactive Figma prototype and approved UI system',
        'Production web portal with automated deployment setup',
        'Webhook integration guide and admin handoff session',
      ],
      exclusions: [
        'Custom ERP ledger synchronization beyond standard webhook events',
        'Native iOS or Android mobile applications',
      ],
      duration: '6 weeks',
      budget: 185000,
      currency: 'INR',
      payment_terms: '40% on kickoff, 40% at UAT sign-off, 20% upon production launch.',
      additional_terms: 'Includes 14 days of post-launch warranty support for defect resolution.',
      workspace_name: config.demoWorkspaceName,
      author_name: config.demoUserName,
      source: 'Manual' as const,
    };

    session.insertProposal({
      proposal_id: p1Id,
      title: p1Snapshot.title,
      client_name: p1Snapshot.client_name,
      client_email: p1Snapshot.client_email,
      overview: p1Snapshot.overview,
      objectives: p1Snapshot.objectives,
      scope_items: p1Snapshot.scope_items,
      deliverables: p1Snapshot.deliverables,
      exclusions: p1Snapshot.exclusions,
      duration: p1Snapshot.duration,
      budget: p1Snapshot.budget,
      currency: p1Snapshot.currency,
      payment_terms: p1Snapshot.payment_terms,
      additional_terms: p1Snapshot.additional_terms,
      status: 'approved',
      created_by: 'Manual',
      share_token: p1Token,
      created_at: hoursAgo(72),
      updated_at: hoursAgo(28),
    });

    session.insertVersion({
      id: p1VersionId,
      proposal_id: p1Id,
      version_number: 1,
      share_token: p1Token,
      status: 'approved',
      snapshot: p1Snapshot,
      published_at: hoursAgo(48),
    });

    session.insertClientResponse({
      response_id: crypto.randomUUID(),
      proposal_id: p1Id,
      version_id: p1VersionId,
      response: 'approved',
      responder_name: 'Rohan Kulkarni, VP Operations',
      feedback: 'Scope and milestone schedule look clear. Ready to start Monday.',
      responded_at: hoursAgo(28),
    });

    // 2. Awaiting approval demo proposal
    const p2VersionId = crypto.randomUUID();
    const p2Token = 'demo-kaveri-wellness-retainer-v1';
    const p2Snapshot = {
      title: 'Checkout Conversion Audit & Analytics Instrumentation',
      client_name: 'Kaveri Botanicals',
      client_email: 'growth@kaveribotanicals.example',
      overview:
        'Comprehensive funnel diagnostics, checkout UX simplification, and clean event tracking across web storefront checkout steps.',
      objectives: [
        'Identify drop-off points between cart review and payment confirmation',
        'Standardize analytics events for acquisition and repeat-order attribution',
      ],
      scope_items: [
        {
          title: 'Funnel & Session Audit',
          description: 'Review 30 days of checkout telemetry and mobile form friction points.',
        },
        {
          title: 'Checkout UI Improvements',
          description: 'Implement address validation, clearer shipping fee previews, and error states.',
        },
      ],
      deliverables: [
        'Written conversion audit & prioritized experiment backlog',
        'Updated checkout flow deployed to staging',
        'Event tracking taxonomy document',
      ],
      exclusions: [
        'Paid media campaign management',
        'Full storefront theme redesign outside checkout',
      ],
      duration: '3 weeks',
      budget: 75000,
      currency: 'INR',
      payment_terms: '50% upfront, 50% upon staging delivery.',
      additional_terms: 'Client provides staging store and analytics read-only access prior to kickoff.',
      workspace_name: config.demoWorkspaceName,
      author_name: config.demoUserName,
      source: 'Manual' as const,
    };

    session.insertProposal({
      proposal_id: p2Id,
      title: p2Snapshot.title,
      client_name: p2Snapshot.client_name,
      client_email: p2Snapshot.client_email,
      overview: p2Snapshot.overview,
      objectives: p2Snapshot.objectives,
      scope_items: p2Snapshot.scope_items,
      deliverables: p2Snapshot.deliverables,
      exclusions: p2Snapshot.exclusions,
      duration: p2Snapshot.duration,
      budget: p2Snapshot.budget,
      currency: p2Snapshot.currency,
      payment_terms: p2Snapshot.payment_terms,
      additional_terms: p2Snapshot.additional_terms,
      status: 'awaiting_approval',
      created_by: 'Manual',
      share_token: p2Token,
      created_at: hoursAgo(36),
      updated_at: hoursAgo(12),
    });

    session.insertVersion({
      id: p2VersionId,
      proposal_id: p2Id,
      version_number: 1,
      share_token: p2Token,
      status: 'awaiting_approval',
      snapshot: p2Snapshot,
      published_at: hoursAgo(12),
    });

    // 3. Draft demo proposal
    const p3Title = 'SOC 2 Readiness Documentation & Access Control Review';
    session.insertProposal({
      proposal_id: p3Id,
      title: p3Title,
      client_name: 'FinLedger Advisory',
      client_email: 'security@finledger.example',
      overview:
        'Prepare internal engineering policy templates, vendor risk register, and quarterly access-review runbooks ahead of external audit.',
      objectives: [
        'Map current production access controls to SOC 2 Trust Services Criteria',
        'Deliver ready-to-adopt security policy templates for engineering and HR',
      ],
      scope_items: [
        {
          title: 'Control Gap Assessment',
          description: 'Review cloud IAM, GitHub branch protections, and automated backup policies.',
        },
        {
          title: 'Policy & Runbook Package',
          description: 'Draft incident response, change management, and onboarding checklists.',
        },
      ],
      deliverables: [
        'SOC 2 readiness gap report',
        '12 customized security policy documents',
        'Quarterly access review spreadsheet & SOP',
      ],
      exclusions: ['External CPA audit fees', 'Penetration testing execution'],
      duration: '4 weeks',
      budget: 110000,
      currency: 'INR',
      payment_terms: '50% on engagement start, 50% on final policy handoff.',
      additional_terms: 'Draft proposal — confirm whether penetration testing coordination should be added.',
      status: 'draft',
      created_by: 'Manual',
      share_token: null,
      created_at: hoursAgo(6),
      updated_at: hoursAgo(6),
    });

    // Activity logs for seeded demo proposals
    const activities = [
      {
        proposal_id: p1Id,
        action: 'proposal_created_manual',
        description: `Created demo proposal "${p1Snapshot.title}"`,
        timestamp: hoursAgo(72),
      },
      {
        proposal_id: p1Id,
        action: 'proposal_published',
        description: `Published v1 of "${p1Snapshot.title}" for client review`,
        timestamp: hoursAgo(48),
      },
      {
        proposal_id: p1Id,
        action: 'client_approved_proposal',
        description: `Rohan Kulkarni, VP Operations approved v1 of "${p1Snapshot.title}"`,
        timestamp: hoursAgo(28),
      },
      {
        proposal_id: p2Id,
        action: 'proposal_created_manual',
        description: `Created demo proposal "${p2Snapshot.title}"`,
        timestamp: hoursAgo(36),
      },
      {
        proposal_id: p2Id,
        action: 'proposal_published',
        description: `Published v1 of "${p2Snapshot.title}" for client review`,
        timestamp: hoursAgo(12),
      },
      {
        proposal_id: p3Id,
        action: 'proposal_created_manual',
        description: `Saved draft demo proposal "${p3Title}"`,
        timestamp: hoursAgo(6),
      },
    ];

    for (const act of activities) {
      session.appendActivityLog(act);
    }

    return { userId };
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  initializeDatabase()
    .then(({ userId }) => {
      console.log(`[ScopeDesk] Database initialized for reviewer user ${userId}.`);
    })
    .catch((err) => {
      console.error('[ScopeDesk] Database initialization failed:', err);
      process.exit(1);
    });
}
