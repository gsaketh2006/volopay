import crypto from 'node:crypto';
import { AppError } from '../errors.js';
import {
  clientResponseSchema,
  proposalInputSchema,
  proposalPatchSchema,
} from '../../shared/schemas.js';
import type {
  ClientResponse,
  CurrencyTotal,
  DashboardSummary,
  Proposal,
  ProposalDetail,
  ProposalSource,
  ProposalVersion,
  PublicProposalView,
} from '../../shared/types.js';
import { withStorageSession } from '../storage/index.js';
import { logActivity } from './activityService.js';

export async function getDashboardSummary(userId: string): Promise<DashboardSummary> {
  return withStorageSession((session) => {
    const proposals = session.getProposals(userId);
    const recentActivity = session.getActivityLogs(userId, 10);

    let draft = 0;
    let awaitingApproval = 0;
    let changesRequested = 0;
    let approved = 0;
    const currencyTotals = new Map<string, number>();

    for (const p of proposals) {
      if (p.status === 'draft') draft += 1;
      else if (p.status === 'awaiting_approval') awaitingApproval += 1;
      else if (p.status === 'changes_requested') changesRequested += 1;
      else if (p.status === 'approved') {
        approved += 1;
        const curr = (p.currency || 'INR').toUpperCase();
        currencyTotals.set(curr, (currencyTotals.get(curr) ?? 0) + Number(p.budget));
      }
    }

    const approvedTotalsByCurrency: CurrencyTotal[] = Array.from(currencyTotals.entries())
      .map(([currency, total]) => ({ currency, total }))
      .sort((a, b) => b.total - a.total);

    return {
      counts: {
        total: proposals.length,
        draft,
        awaiting_approval: awaitingApproval,
        changes_requested: changesRequested,
        approved,
      },
      approved_totals_by_currency: approvedTotalsByCurrency,
      recent_proposals: proposals.slice(0, 6),
      recent_activity: recentActivity,
    };
  });
}

export async function listProposals(
  userId: string,
  filters: { search?: string; status?: string } = {}
): Promise<Proposal[]> {
  return withStorageSession((session) => {
    let proposals = session.getProposals(userId);

    if (filters.status && filters.status !== 'all') {
      proposals = proposals.filter((p) => p.status === filters.status);
    }

    if (filters.search && filters.search.trim()) {
      const needle = filters.search.trim().toLowerCase();
      proposals = proposals.filter(
        (p) =>
          p.title.toLowerCase().includes(needle) ||
          p.client_name.toLowerCase().includes(needle)
      );
    }

    return proposals;
  });
}

export async function getProposalDetail(
  userId: string,
  proposalId: string
): Promise<ProposalDetail | null> {
  return withStorageSession((session) => {
    const proposal = session.getProposalById(userId, proposalId);
    if (!proposal) return null;

    const versions = session.getVersionsByProposalId(proposalId);
    const responses = session.getResponsesByProposalId(proposalId);
    const activities = session
      .getActivityLogs(userId, 200)
      .filter((a) => a.proposal_id === proposalId)
      .slice(0, 30);

    return {
      ...proposal,
      versions,
      responses,
      activities,
    };
  });
}

export async function createProposal(
  userId: string,
  rawInput: unknown,
  options: {
    source: ProposalSource;
  }
): Promise<Proposal> {
  const parsed = proposalInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError(400, 'Invalid proposal input', parsed.error.flatten());
  }
  const input = parsed.data;

  return withStorageSession(async (session) => {
    const now = new Date().toISOString();
    const proposalId = crypto.randomUUID();

    session.insertProposal({
      proposal_id: proposalId,
      title: input.title,
      client_name: input.client_name,
      client_email: input.client_email,
      overview: input.overview,
      objectives: input.objectives,
      scope_items: input.scope_items,
      deliverables: input.deliverables,
      exclusions: input.exclusions,
      duration: input.duration,
      budget: input.budget,
      currency: input.currency,
      payment_terms: input.payment_terms,
      additional_terms: input.additional_terms,
      status: 'draft',
      created_by: options.source,
      share_token: null,
      created_at: now,
      updated_at: now,
    });

    const isClaude = options.source === 'Claude';
    await logActivity({
      proposalId,
      eventType: isClaude ? 'proposal_created_claude' : 'proposal_created_manual',
      summary: isClaude
        ? `Claude created draft proposal "${input.title}" for ${input.client_name}`
        : `Created draft proposal "${input.title}" for ${input.client_name}`,
      session,
    });

    const created = session.getProposalById(userId, proposalId);
    if (!created) {
      throw new AppError(500, 'Failed to read created proposal from database.xlsx');
    }
    return created;
  });
}

export async function updateProposal(
  userId: string,
  proposalId: string,
  rawPatch: unknown,
  options: {
    source: 'Claude' | 'Freelancer';
    mcpRestricted?: boolean;
  }
): Promise<Proposal> {
  const parsed = proposalPatchSchema.safeParse(rawPatch);
  if (!parsed.success) {
    throw new AppError(400, 'Invalid proposal update payload', parsed.error.flatten());
  }
  const patch = parsed.data;

  return withStorageSession(async (session) => {
    const existing = session.getProposalById(userId, proposalId);
    if (!existing) {
      throw new AppError(404, 'Proposal not found');
    }

    if (existing.status === 'approved') {
      throw new AppError(
        409,
        'Approved proposals cannot be modified directly. Create a new revision first so client approval remains tied to the exact approved scope.'
      );
    }

    if (existing.status === 'awaiting_approval') {
      throw new AppError(
        409,
        options.mcpRestricted
          ? 'This proposal is currently awaiting client approval. Claude can only update drafts or proposals where changes were requested.'
          : 'This proposal is currently published and awaiting client approval. Create a new revision to edit without altering the live published version.'
      );
    }

    const merged = {
      title: patch.title ?? existing.title,
      client_name: patch.client_name ?? existing.client_name,
      client_email: patch.client_email ?? existing.client_email,
      overview: patch.overview ?? existing.overview,
      objectives: patch.objectives ?? existing.objectives,
      scope_items: patch.scope_items ?? existing.scope_items,
      deliverables: patch.deliverables ?? existing.deliverables,
      exclusions: patch.exclusions ?? existing.exclusions,
      duration: patch.duration ?? existing.duration,
      budget: patch.budget ?? existing.budget,
      currency: patch.currency ?? existing.currency,
      payment_terms: patch.payment_terms ?? existing.payment_terms,
      additional_terms: patch.additional_terms ?? existing.additional_terms,
    };

    const fullCheck = proposalInputSchema.safeParse(merged);
    if (!fullCheck.success) {
      throw new AppError(400, 'Resulting proposal fields are invalid', fullCheck.error.flatten());
    }
    const valid = fullCheck.data;

    session.updateProposalFields(proposalId, {
      ...valid,
      updated_at: new Date().toISOString(),
    });

    await logActivity({
      proposalId,
      eventType: options.source === 'Claude' ? 'proposal_edited_claude' : 'proposal_edited',
      summary:
        options.source === 'Claude'
          ? `Claude updated proposal "${valid.title}"`
          : `Updated proposal "${valid.title}"`,
      session,
    });

    const updated = session.getProposalById(userId, proposalId);
    if (!updated) {
      throw new AppError(404, 'Proposal not found');
    }
    return updated;
  });
}

export async function createProposalRevision(
  userId: string,
  proposalId: string
): Promise<Proposal> {
  return withStorageSession(async (session) => {
    const existing = session.getProposalById(userId, proposalId);
    if (!existing) {
      throw new AppError(404, 'Proposal not found');
    }

    if (existing.status === 'draft') {
      return existing;
    }

    session.supersedeAwaitingVersions(proposalId);

    const existingVersions = session.getVersionsByProposalId(proposalId);
    const maxVersion = existingVersions.reduce((max, v) => Math.max(max, v.version_number), 0);
    const nextVersion = maxVersion + 1;

    session.updateProposalFields(proposalId, {
      status: 'draft',
      share_token: null,
      updated_at: new Date().toISOString(),
    });

    await logActivity({
      proposalId,
      eventType: 'proposal_revision_created',
      summary: `Started draft revision v${nextVersion} of "${existing.title}"`,
      session,
    });

    const updated = session.getProposalById(userId, proposalId);
    if (!updated) {
      throw new AppError(404, 'Proposal not found');
    }
    return updated;
  });
}

export async function publishProposal(
  userId: string,
  proposalId: string,
  actor: string,
  workspaceName: string
): Promise<{ proposal: Proposal; version: ProposalVersion }> {
  return withStorageSession(async (session) => {
    const existing = session.getProposalById(userId, proposalId);
    if (!existing) {
      throw new AppError(404, 'Proposal not found');
    }

    if (existing.status === 'approved') {
      throw new AppError(
        409,
        'This proposal is already approved. Create a new revision before publishing updated terms.'
      );
    }

    if (existing.status === 'awaiting_approval' && existing.share_token) {
      const activeVersion = session.findVersionByShareToken(existing.share_token);
      if (activeVersion) {
        return { proposal: existing, version: activeVersion };
      }
    }

    const validation = proposalInputSchema.safeParse(existing);
    if (!validation.success) {
      throw new AppError(
        400,
        'Proposal is incomplete and cannot be published yet',
        validation.error.flatten()
      );
    }
    const valid = validation.data;

    const existingVersions = session.getVersionsByProposalId(proposalId);
    const maxVersion = existingVersions.reduce((max, v) => Math.max(max, v.version_number), 0);
    const versionNumber = Math.max(existing.current_version_number, maxVersion + 1);

    const versionId = crypto.randomUUID();
    const shareToken = crypto.randomBytes(24).toString('base64url');
    const now = new Date().toISOString();

    const version: ProposalVersion = {
      id: versionId,
      proposal_id: proposalId,
      version_number: versionNumber,
      share_token: shareToken,
      status: 'awaiting_approval',
      snapshot: {
        ...valid,
        workspace_name: workspaceName,
        author_name: actor,
        source: existing.source,
      },
      published_at: now,
    };

    session.insertVersion(version);
    session.updateProposalFields(proposalId, {
      status: 'awaiting_approval',
      share_token: shareToken,
      updated_at: now,
    });

    await logActivity({
      proposalId,
      eventType: 'proposal_published',
      summary: `Published v${versionNumber} of "${valid.title}" for ${valid.client_name}`,
      session,
    });

    const updated = session.getProposalById(userId, proposalId);
    if (!updated) {
      throw new AppError(404, 'Proposal not found');
    }

    return { proposal: updated, version };
  });
}

export async function deleteDraftProposal(
  userId: string,
  proposalId: string
): Promise<void> {
  await withStorageSession((session) => {
    const existing = session.getProposalById(userId, proposalId);
    if (!existing) {
      throw new AppError(404, 'Proposal not found');
    }
    if (existing.status !== 'draft') {
      throw new AppError(409, 'Only draft proposals can be deleted.');
    }

    session.deleteProposal(proposalId);
  });
}

export async function getPublicProposalByToken(
  shareToken: string
): Promise<PublicProposalView | null> {
  const token = shareToken.trim();
  if (!token || token.length > 128) return null;

  return withStorageSession((session) => {
    const version = session.findVersionByShareToken(token);
    if (!version) return null;
    const response = session.findResponseByVersionId(version.id);

    return {
      version_id: version.id,
      proposal_id: version.proposal_id,
      version_number: version.version_number,
      published_at: version.published_at,
      status: version.status,
      snapshot: version.snapshot,
      response,
    };
  });
}

export async function submitClientResponse(
  shareToken: string,
  rawInput: unknown
): Promise<{ view: PublicProposalView; response: ClientResponse }> {
  const token = shareToken.trim();
  if (!token || token.length > 128) {
    throw new AppError(404, 'Proposal link not found');
  }

  const parsed = clientResponseSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError(400, 'Invalid response submission', parsed.error.flatten());
  }
  const input = parsed.data;

  if (input.decision === 'changes_requested' && !input.feedback.trim()) {
    throw new AppError(400, 'Please describe the requested changes before submitting.');
  }

  return withStorageSession(async (session) => {
    const version = session.findVersionByShareToken(token);
    if (!version) {
      throw new AppError(404, 'Proposal link is invalid or no longer exists');
    }

    if (version.status === 'superseded') {
      throw new AppError(
        409,
        'This proposal link belongs to a superseded revision. Please ask for the latest published link.'
      );
    }

    const existingResponse = session.findResponseByVersionId(version.id);
    if (existingResponse || version.status !== 'awaiting_approval') {
      throw new AppError(
        409,
        'A client decision has already been recorded for this published revision.'
      );
    }

    const users = session.getUsers();
    const ownerId = users[0]?.user_id;
    const proposal = ownerId ? session.getProposalById(ownerId, version.proposal_id) : null;
    if (!proposal) {
      throw new AppError(404, 'Associated proposal no longer exists');
    }

    const responderName = input.responder_name.trim() || version.snapshot.client_name;
    const now = new Date().toISOString();
    const response = session.insertClientResponse({
      response_id: crypto.randomUUID(),
      proposal_id: version.proposal_id,
      version_id: version.id,
      response: input.decision,
      responder_name: responderName,
      feedback: input.feedback.trim(),
      responded_at: now,
    });

    session.updateVersionStatus(version.id, input.decision);

    // Only update top-level proposal status if this version is the currently published share token
    if (proposal.share_token === token) {
      session.updateProposalFields(proposal.id, {
        status: input.decision,
        updated_at: now,
      });
    }

    await logActivity({
      proposalId: proposal.id,
      eventType:
        input.decision === 'approved'
          ? 'client_approved_proposal'
          : 'client_requested_changes',
      summary:
        input.decision === 'approved'
          ? `${responderName} approved v${version.version_number} of "${version.snapshot.title}"`
          : `${responderName} requested changes on v${version.version_number} of "${version.snapshot.title}"`,
      session,
    });

    const view: PublicProposalView = {
      version_id: version.id,
      proposal_id: version.proposal_id,
      version_number: version.version_number,
      published_at: version.published_at,
      status: input.decision,
      snapshot: version.snapshot,
      response,
    };

    return { view, response };
  });
}
