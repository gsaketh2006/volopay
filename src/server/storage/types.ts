import type {
  ActivityLog,
  ClientDecision,
  ClientResponse,
  Proposal,
  ProposalContent,
  ProposalSource,
  ProposalStatus,
  ProposalVersion,
  ProposalVersionStatus,
  ScopeItem,
} from '../../shared/types.js';

export const WORKSHEET_SCHEMAS = {
  Users: ['user_id', 'name', 'email', 'password_hash', 'created_at'],
  Proposals: [
    'proposal_id',
    'title',
    'client_name',
    'client_email',
    'overview',
    'objectives',
    'scope_of_work',
    'deliverables',
    'exclusions',
    'duration',
    'budget',
    'currency',
    'payment_terms',
    'additional_terms',
    'status',
    'created_by',
    'share_token',
    'created_at',
    'updated_at',
  ],
  Proposal_Versions: [
    'version_id',
    'proposal_id',
    'version_number',
    'proposal_data',
    'published_at',
  ],
  Client_Responses: [
    'response_id',
    'proposal_id',
    'version_id',
    'response',
    'feedback',
    'responded_at',
  ],
  Activity_Logs: [
    'activity_id',
    'proposal_id',
    'action',
    'description',
    'timestamp',
  ],
} as const;

export type WorksheetName = keyof typeof WORKSHEET_SCHEMAS;

export const DEMO_PROPOSAL_IDS = new Set([
  '11111111-1111-4111-8111-000000000001',
  '11111111-1111-4111-8111-000000000002',
  '11111111-1111-4111-8111-000000000003',
]);

export interface StoredUser {
  user_id: string;
  name: string;
  email: string;
  password_hash: string;
  created_at: string;
}

export interface StoredVersionData extends ProposalContent {
  workspace_name: string;
  author_name: string;
  source: ProposalSource;
  share_token: string;
  status: ProposalVersionStatus;
}

export interface StorageSession {
  getUsers(): StoredUser[];
  upsertUser(user: StoredUser): void;
  getProposals(userId: string): Proposal[];
  getProposalById(userId: string, proposalId: string): Proposal | null;
  insertProposal(record: {
    proposal_id: string;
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
    status: ProposalStatus;
    created_by: ProposalSource;
    share_token: string | null;
    created_at: string;
    updated_at: string;
  }): void;
  updateProposalFields(
    proposalId: string,
    updates: Partial<{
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
      status: ProposalStatus;
      share_token: string | null;
      updated_at: string;
    }>
  ): boolean;
  deleteProposal(proposalId: string): boolean;
  getVersionsByProposalId(proposalId: string): ProposalVersion[];
  findVersionByShareToken(shareToken: string): ProposalVersion | null;
  insertVersion(version: ProposalVersion): void;
  updateVersionStatus(versionId: string, status: ProposalVersionStatus): boolean;
  supersedeAwaitingVersions(proposalId: string): void;
  getResponsesByProposalId(proposalId: string): ClientResponse[];
  findResponseByVersionId(versionId: string): ClientResponse | null;
  insertClientResponse(params: {
    response_id: string;
    proposal_id: string;
    version_id: string;
    response: ClientDecision;
    responder_name: string;
    feedback: string;
    responded_at: string;
  }): ClientResponse;
  getActivityLogs(userId: string, limit?: number): ActivityLog[];
  appendActivityLog(entry: {
    activity_id?: string;
    proposal_id?: string | null;
    action: string;
    description: string;
    timestamp?: string;
  }): void;
}
