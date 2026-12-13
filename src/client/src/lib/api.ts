import type {
  ActivityLog,
  AuthUser,
  ClientResponse,
  DashboardSummary,
  McpStatusSummary,
  Proposal,
  ProposalContent,
  ProposalDetail,
  ProposalVersion,
  PublicProposalView,
} from '@shared/types';

export class ApiError extends Error {
  public readonly status: number;
  public readonly details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

async function request<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(url, {
    ...init,
    headers,
    credentials: 'include',
  });

  const isJson = response.headers.get('content-type')?.includes('application/json');
  const payload = isJson ? await response.json() : null;

  if (!response.ok) {
    throw new ApiError(
      response.status,
      payload?.error || `Request failed with status ${response.status}`,
      payload?.details
    );
  }

  return payload as T;
}

export interface McpEndpointInfo extends McpStatusSummary {
  endpoint_url: string;
  auth_headers: string[];
  token_configured: boolean;
}

export const api = {
  login(email: string, password: string) {
    return request<{ user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },
  logout() {
    return request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
  },
  me() {
    return request<{ user: AuthUser }>('/api/auth/me');
  },
  getDashboard() {
    return request<DashboardSummary>('/api/dashboard');
  },
  getActivity(limit = 60) {
    return request<{ activities: ActivityLog[] }>(`/api/activity?limit=${limit}`);
  },
  getMcpStatus() {
    return request<McpEndpointInfo>('/api/mcp-status');
  },
  listProposals(params: { search?: string; status?: string } = {}) {
    const query = new URLSearchParams();
    if (params.search?.trim()) query.set('search', params.search.trim());
    if (params.status && params.status !== 'all') query.set('status', params.status);
    const qs = query.toString();
    return request<{ proposals: Proposal[] }>(`/api/proposals${qs ? `?${qs}` : ''}`);
  },
  getProposal(id: string) {
    return request<{ proposal: ProposalDetail }>(`/api/proposals/${id}`);
  },
  createProposal(data: ProposalContent) {
    return request<{ proposal: Proposal }>('/api/proposals', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  updateProposal(id: string, data: Partial<ProposalContent>) {
    return request<{ proposal: Proposal }>(`/api/proposals/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },
  publishProposal(id: string) {
    return request<{ proposal: Proposal; version: ProposalVersion }>(
      `/api/proposals/${id}/publish`,
      { method: 'POST' }
    );
  },
  reviseProposal(id: string) {
    return request<{ proposal: Proposal }>(`/api/proposals/${id}/revise`, {
      method: 'POST',
    });
  },
  deleteProposal(id: string) {
    return request<{ ok: boolean }>(`/api/proposals/${id}`, { method: 'DELETE' });
  },
  getPublicProposal(shareToken: string) {
    return request<{ proposal: PublicProposalView }>(
      `/api/public/proposals/${encodeURIComponent(shareToken)}`
    );
  },
  submitClientResponse(
    shareToken: string,
    payload: {
      decision: 'approved' | 'changes_requested';
      feedback: string;
      responder_name: string;
    }
  ) {
    return request<{ view: PublicProposalView; response: ClientResponse }>(
      `/api/public/proposals/${encodeURIComponent(shareToken)}/respond`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },
};
