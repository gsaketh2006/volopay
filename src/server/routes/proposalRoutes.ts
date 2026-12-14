import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { AppError } from '../errors.js';
import { requireAuth, type AuthenticatedRequest } from '../services/authService.js';
import { getMcpStatusSummary, listActivity } from '../services/activityService.js';
import {
  createProposal,
  createProposalRevision,
  deleteDraftProposal,
  getDashboardSummary,
  getProposalDetail,
  listProposals,
  publishProposal,
  updateProposal,
} from '../services/proposalService.js';

const uuidSchema = z.string().uuid('Invalid proposal ID');

export const proposalRouter = Router();

proposalRouter.use(requireAuth);

proposalRouter.get('/dashboard', async (req: AuthenticatedRequest, res, next) => {
  try {
    const summary = await getDashboardSummary(req.user!.id);
    res.json(summary);
  } catch (err) {
    next(err);
  }
});

proposalRouter.get('/activity', async (req: AuthenticatedRequest, res, next) => {
  try {
    const limit = Number.parseInt(String(req.query.limit ?? '60'), 10) || 60;
    const activities = await listActivity(req.user!.id, limit);
    res.json({ activities });
  } catch (err) {
    next(err);
  }
});

proposalRouter.get('/mcp-status', async (req: AuthenticatedRequest, res, next) => {
  try {
    const summary = await getMcpStatusSummary(req.user!.id);
    const forwardedHost = req.header('x-forwarded-host')?.trim();
    const forwardedProto = req.header('x-forwarded-proto')?.trim() || req.protocol;
    const requestOrigin = forwardedHost
      ? `${forwardedProto}://${forwardedHost}`
      : `${req.protocol}://${req.get('host')}`;
    const baseUrl =
      forwardedHost || !config.isProduction ? requestOrigin : config.appBaseUrl || requestOrigin;
    res.json({
      ...summary,
      endpoint_url: `${baseUrl}/mcp`,
      auth_headers: ['Authorization: Bearer <MCP_ACCESS_TOKEN>', 'X-ScopeDesk-Token: <MCP_ACCESS_TOKEN>'],
      token_configured: Boolean(config.mcpAccessToken),
    });
  } catch (err) {
    next(err);
  }
});

proposalRouter.get('/proposals', async (req: AuthenticatedRequest, res, next) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const proposals = await listProposals(req.user!.id, { search, status });
    res.json({ proposals });
  } catch (err) {
    next(err);
  }
});

proposalRouter.get('/proposals/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      throw new AppError(400, 'Invalid proposal ID');
    }
    const detail = await getProposalDetail(req.user!.id, idCheck.data);
    if (!detail) {
      throw new AppError(404, 'Proposal not found');
    }
    res.json({ proposal: detail });
  } catch (err) {
    next(err);
  }
});

proposalRouter.post('/proposals', async (req: AuthenticatedRequest, res, next) => {
  try {
    const proposal = await createProposal(req.user!.id, req.body, {
      source: 'Manual',
    });
    res.status(201).json({ proposal });
  } catch (err) {
    next(err);
  }
});

proposalRouter.patch('/proposals/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      throw new AppError(400, 'Invalid proposal ID');
    }
    const proposal = await updateProposal(req.user!.id, idCheck.data, req.body, {
      source: 'Freelancer',
    });
    res.json({ proposal });
  } catch (err) {
    next(err);
  }
});

proposalRouter.post('/proposals/:id/publish', async (req: AuthenticatedRequest, res, next) => {
  try {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      throw new AppError(400, 'Invalid proposal ID');
    }
    const result = await publishProposal(
      req.user!.id,
      idCheck.data,
      req.user!.name,
      req.user!.workspace_name
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
});

proposalRouter.post('/proposals/:id/revise', async (req: AuthenticatedRequest, res, next) => {
  try {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      throw new AppError(400, 'Invalid proposal ID');
    }
    const proposal = await createProposalRevision(req.user!.id, idCheck.data);
    res.json({ proposal });
  } catch (err) {
    next(err);
  }
});

proposalRouter.delete('/proposals/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      throw new AppError(400, 'Invalid proposal ID');
    }
    await deleteDraftProposal(req.user!.id, idCheck.data);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
