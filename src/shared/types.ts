export type ProposalStatus =
  | 'draft'
  | 'awaiting_approval'
  | 'changes_requested'
  | 'approved';

export type ProposalSource = 'Claude' | 'Manual';

export type ClientDecision = 'approved' | 'changes_requested';

export type ActivityEventType =
  | 'proposal_created_claude'
  | 'proposal_created_manual'
  | 'proposal_edited'
  | 'proposal_edited_claude'
  | 'proposal_revision_created'
  | 'proposal_published'
  | 'client_requested_changes'
  | 'client_approved_proposal'
  | 'mcp_connected';

export interface ScopeItem {
  title: string;
  description: string;
}

export interface ProposalContent {
  title: string;
  client_name: string;
  client_email: string;
  overview: string;
  objectives: string[];
  scope_items: ScopeItem[];
  deliverables: string[];
  exclusions: string[];
  duration: string;
  budget: number;
  currency: string;
  payment_terms: string;
  additional_terms: string;
}

export interface Proposal extends ProposalContent {
  id: string;
  user_id: string;
  status: ProposalStatus;
  source: ProposalSource;
  is_demo: boolean;
  current_version_number: number;
  published_version_id: string | null;
  share_token: string | null;
  created_at: string;
  updated_at: string;
}

export type ProposalVersionStatus = ProposalStatus | 'superseded';

export interface ProposalVersion {
  id: string;
  proposal_id: string;
  version_number: number;
  share_token: string;
  status: ProposalVersionStatus;
  snapshot: ProposalContent & {
    workspace_name: string;
    author_name: string;
    source: ProposalSource;
  };
  published_at: string;
}

export interface ClientResponse {
  id: string;
  proposal_id: string;
  proposal_version_id: string;
  decision: ClientDecision;
  feedback: string;
  responder_name: string;
  responded_at: string;
}

export interface ActivityLog {
  id: string;
  user_id: string;
  proposal_id: string | null;
  proposal_title?: string | null;
  event_type: ActivityEventType;
  actor: string;
  source: 'Claude' | 'Freelancer' | 'Client' | 'System';
  summary: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface ProposalDetail extends Proposal {
  versions: ProposalVersion[];
  responses: ClientResponse[];
  activities: ActivityLog[];
}

export interface CurrencyTotal {
  currency: string;
  total: number;
}

export interface DashboardSummary {
  counts: {
    total: number;
    draft: number;
    awaiting_approval: number;
    changes_requested: number;
    approved: number;
  };
  approved_totals_by_currency: CurrencyTotal[];
  recent_proposals: Proposal[];
  recent_activity: ActivityLog[];
}

export interface McpStatusSummary {
  has_activity: boolean;
  last_event_at: string | null;
  last_event_summary: string | null;
  total_mcp_events: number;
  claude_proposals_count: number;
}

export interface PublicProposalView {
  version_id: string;
  proposal_id: string;
  version_number: number;
  published_at: string;
  status: ProposalVersionStatus;
  snapshot: ProposalContent & {
    workspace_name: string;
    author_name: string;
    source: ProposalSource;
  };
  response: ClientResponse | null;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  workspace_name: string;
}
