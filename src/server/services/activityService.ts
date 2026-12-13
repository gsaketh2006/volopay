import { withStorageSession, type StorageSession } from '../storage/index.js';
import type { ActivityEventType, ActivityLog, McpStatusSummary } from '../../shared/types.js';

interface LogActivityParams {
  proposalId?: string | null;
  eventType: ActivityEventType;
  summary: string;
  session?: StorageSession;
}

export async function logActivity(params: LogActivityParams): Promise<void> {
  if (params.session) {
    params.session.appendActivityLog({
      proposal_id: params.proposalId ?? null,
      action: params.eventType,
      description: params.summary,
    });
    return;
  }

  await withStorageSession((session) => {
    session.appendActivityLog({
      proposal_id: params.proposalId ?? null,
      action: params.eventType,
      description: params.summary,
    });
  });
}

export async function listActivity(userId: string, limit = 50): Promise<ActivityLog[]> {
  const safeLimit = Math.min(Math.max(1, limit), 200);
  return withStorageSession((session) => session.getActivityLogs(userId, safeLimit));
}

export async function getMcpStatusSummary(userId: string): Promise<McpStatusSummary> {
  return withStorageSession((session) => {
    const allLogs = session.getActivityLogs(userId, 500);
    const mcpEvents = allLogs.filter((l) => l.source === 'Claude');
    const proposals = session.getProposals(userId);
    const claudeProposalsCount = proposals.filter((p) => p.source === 'Claude').length;

    return {
      has_activity: mcpEvents.length > 0,
      last_event_at: mcpEvents[0]?.created_at ?? null,
      last_event_summary: mcpEvents[0]?.summary ?? null,
      total_mcp_events: mcpEvents.length,
      claude_proposals_count: claudeProposalsCount,
    };
  });
}
