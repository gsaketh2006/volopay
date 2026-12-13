import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { proposalStatusSchema } from '../../shared/schemas.js';
import { AppError } from '../errors.js';
import { logActivity } from '../services/activityService.js';
import { getWorkspaceOwner } from '../services/authService.js';
import {
  createProposal,
  getProposalDetail,
  listProposals,
  updateProposal,
} from '../services/proposalService.js';

const mcpScopeItemSchema = z.union([
  z.string().min(1),
  z.object({
    title: z.string().min(1).describe('Short title of the scope workstream'),
    description: z.string().optional().describe('Details of what is included in this scope item'),
  }),
]);

export function createScopeDeskMcpServer(baseUrl: string): McpServer {
  const server = new McpServer({
    name: 'ScopeDesk',
    version: '1.0.0',
  });

  server.registerTool(
    'create_proposal',
    {
      title: 'Create Proposal Draft',
      description:
        'Create a new structured project proposal draft inside ScopeDesk. Saves permanently as a Draft created by Claude so a human can review, edit, and publish it for client approval.',
      inputSchema: {
        title: z.string().min(3).describe('Clear title for the project proposal'),
        client_name: z.string().min(2).describe('Name of the client or organization'),
        client_email: z.string().optional().describe('Optional client contact email address'),
        overview: z.string().min(10).describe('Project overview and summary of business goals'),
        objectives: z.array(z.string().min(1)).min(1).describe('List of key project objectives'),
        scope_items: z
          .array(mcpScopeItemSchema)
          .min(1)
          .describe('Structured scope items or workstreams included in the project'),
        deliverables: z.array(z.string().min(1)).min(1).describe('List of concrete deliverables'),
        exclusions: z
          .array(z.string().min(1))
          .optional()
          .describe('Explicit out-of-scope exclusions'),
        duration: z.string().min(1).describe('Estimated project timeline, e.g. "30 days" or "4 weeks"'),
        budget: z.number().nonnegative().describe('Numeric total project budget'),
        currency: z
          .string()
          .length(3)
          .optional()
          .default('INR')
          .describe('3-letter ISO currency code such as INR or USD'),
        payment_terms: z
          .string()
          .min(3)
          .optional()
          .default('50% upfront upon approval, 50% on final delivery')
          .describe('Payment schedule and milestone terms'),
        additional_terms: z
          .string()
          .optional()
          .describe('Optional additional commercial terms, assumptions, or support window'),
      },
    },
    async (args) => {
      try {
        const owner = await getWorkspaceOwner();
        const proposal = await createProposal(owner.id, args, {
          source: 'Claude',
        });

        const directUrl = `${baseUrl}/proposals/${proposal.id}`;
        const result = {
          success: true,
          proposal_id: proposal.id,
          title: proposal.title,
          client_name: proposal.client_name,
          status: proposal.status,
          source: proposal.source,
          direct_link: directUrl,
        };

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(result, null, 2),
            },
          ],
        };
      } catch (err) {
        const message = err instanceof AppError ? err.message : 'Failed to create proposal';
        return {
          isError: true,
          content: [{ type: 'text', text: message }],
        };
      }
    }
  );

  server.registerTool(
    'list_proposals',
    {
      title: 'List Workspace Proposals',
      description:
        'List proposals belonging to the authenticated ScopeDesk workspace, optionally filtered by status.',
      inputSchema: {
        status: proposalStatusSchema
          .optional()
          .describe('Optional filter: draft, awaiting_approval, changes_requested, or approved'),
      },
    },
    async (args) => {
      try {
        const owner = await getWorkspaceOwner();
        const proposals = await listProposals(owner.id, { status: args.status });

        await logActivity({
          eventType: 'mcp_connected',
          summary: `Claude listed ${proposals.length} workspace proposal(s)`,
        });

        const formatted = proposals.map((p) => ({
          id: p.id,
          title: p.title,
          client_name: p.client_name,
          status: p.status,
          source: p.source,
          is_demo: p.is_demo,
          budget: p.budget,
          currency: p.currency,
          duration: p.duration,
          updated_at: p.updated_at,
          direct_link: `${baseUrl}/proposals/${p.id}`,
        }));

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({ count: formatted.length, proposals: formatted }, null, 2),
            },
          ],
        };
      } catch (err) {
        const message = err instanceof AppError ? err.message : 'Failed to list proposals';
        return {
          isError: true,
          content: [{ type: 'text', text: message }],
        };
      }
    }
  );

  server.registerTool(
    'get_proposal',
    {
      title: 'Get Proposal Details',
      description: 'Fetch full structured details, revision history, and client feedback for an existing proposal by ID.',
      inputSchema: {
        proposal_id: z.string().uuid().describe('UUID of the proposal in ScopeDesk'),
      },
    },
    async (args) => {
      try {
        const owner = await getWorkspaceOwner();
        const detail = await getProposalDetail(owner.id, args.proposal_id);
        if (!detail) {
          return {
            isError: true,
            content: [{ type: 'text', text: `Proposal ${args.proposal_id} was not found.` }],
          };
        }

        await logActivity({
          proposalId: detail.id,
          eventType: 'mcp_connected',
          summary: `Claude retrieved proposal "${detail.title}"`,
        });

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  ...detail,
                  direct_link: `${baseUrl}/proposals/${detail.id}`,
                },
                null,
                2
              ),
            },
          ],
        };
      } catch (err) {
        const message = err instanceof AppError ? err.message : 'Failed to retrieve proposal';
        return {
          isError: true,
          content: [{ type: 'text', text: message }],
        };
      }
    }
  );

  server.registerTool(
    'update_proposal',
    {
      title: 'Update Draft Proposal',
      description:
        'Update editable fields of an existing Draft or Changes Requested proposal in ScopeDesk. Cannot publish proposals or modify Approved / Awaiting Approval proposals.',
      inputSchema: {
        proposal_id: z.string().uuid().describe('UUID of the proposal to update'),
        title: z.string().min(3).optional(),
        client_name: z.string().min(2).optional(),
        client_email: z.string().optional(),
        overview: z.string().min(10).optional(),
        objectives: z.array(z.string().min(1)).min(1).optional(),
        scope_items: z.array(mcpScopeItemSchema).min(1).optional(),
        deliverables: z.array(z.string().min(1)).min(1).optional(),
        exclusions: z.array(z.string().min(1)).optional(),
        duration: z.string().min(1).optional(),
        budget: z.number().nonnegative().optional(),
        currency: z.string().length(3).optional(),
        payment_terms: z.string().min(3).optional(),
        additional_terms: z.string().optional(),
      },
    },
    async (args) => {
      try {
        const owner = await getWorkspaceOwner();
        const { proposal_id, ...patch } = args;
        const updated = await updateProposal(owner.id, proposal_id, patch, {
          source: 'Claude',
          mcpRestricted: true,
        });

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  success: true,
                  proposal_id: updated.id,
                  title: updated.title,
                  status: updated.status,
                  updated_at: updated.updated_at,
                  direct_link: `${baseUrl}/proposals/${updated.id}`,
                },
                null,
                2
              ),
            },
          ],
        };
      } catch (err) {
        const message = err instanceof AppError ? err.message : 'Failed to update proposal';
        return {
          isError: true,
          content: [{ type: 'text', text: message }],
        };
      }
    }
  );

  return server;
}
