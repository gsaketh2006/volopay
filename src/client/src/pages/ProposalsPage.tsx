import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Proposal, ProposalStatus } from '@shared/types';
import { Check, Copy, ExternalLink, Plus, Search, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { SkeletonBlock } from '../components/Skeleton';
import { DemoBadge, SourceBadge, StatusBadge } from '../components/StatusBadge';
import { ApiError, api } from '../lib/api';
import { formatMoney, formatRelativeTime } from '../lib/format';

const STATUS_TABS: Array<{ value: 'all' | ProposalStatus; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'draft', label: 'Draft' },
  { value: 'awaiting_approval', label: 'Awaiting approval' },
  { value: 'changes_requested', label: 'Changes requested' },
  { value: 'approved', label: 'Approved' },
];

export function ProposalsPage() {
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ProposalStatus>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Proposal | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadProposals = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.listProposals({ search, status: statusFilter });
      setProposals(res.proposals);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load proposals');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadProposals();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadProposals]);

  async function handleCopyShareLink(proposal: Proposal) {
    if (!proposal.share_token) return;
    const url = `${window.location.origin}/p/${proposal.share_token}`;
    await navigator.clipboard.writeText(url);
    setCopiedId(proposal.id);
    setTimeout(() => setCopiedId(null), 2000);
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteProposal(deleteTarget.id);
      setDeleteTarget(null);
      await loadProposals();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete draft');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink">Proposals</h1>
          <p className="mt-0.5 text-sm text-muted">
            Review Claude drafts, edit scope terms, publish client links, and track approvals.
          </p>
        </div>
        <Link to="/proposals/new" className="btn-primary self-start sm:self-auto">
          <Plus className="h-4 w-4" />
          <span>New Proposal</span>
        </Link>
      </div>

      {/* Filters */}
      <div className="card p-4 space-y-3">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by proposal title or client name..."
              aria-label="Search proposals"
              className="input-field pl-9"
            />
          </div>

          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter by status">
            {STATUS_TABS.map((tab) => {
              const active = statusFilter === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(tab.value)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-accent text-white'
                      : 'border border-border bg-surface text-muted hover:bg-canvas hover:text-ink'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {error ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      {/* Table */}
      <div className="card overflow-hidden">
        {loading ? (
          <div className="p-5 space-y-3">
            <SkeletonBlock className="h-10 w-full" />
            <SkeletonBlock className="h-10 w-full" />
            <SkeletonBlock className="h-10 w-full" />
          </div>
        ) : proposals.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-ink">No matching proposals found</p>
            <p className="mt-1 text-sm text-muted">
              {search || statusFilter !== 'all'
                ? 'Try clearing your search or status filter.'
                : 'Create a new proposal or send one from Claude via MCP.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-border text-left text-sm">
              <thead className="bg-canvas text-xs font-medium uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-3">Proposal</th>
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3">Source</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Budget</th>
                  <th className="px-4 py-3">Updated</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-surface">
                {proposals.map((proposal) => (
                  <tr key={proposal.id} className="hover:bg-canvas/60">
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <Link
                          to={`/proposals/${proposal.id}`}
                          className="font-medium text-ink hover:text-accent hover:underline"
                        >
                          {proposal.title}
                        </Link>
                        {proposal.is_demo ? <DemoBadge /> : null}
                      </div>
                      <div className="mt-0.5 text-xs text-muted">{proposal.duration}</div>
                    </td>
                    <td className="px-4 py-3.5 text-ink">{proposal.client_name}</td>
                    <td className="px-4 py-3.5">
                      <SourceBadge source={proposal.source} />
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={proposal.status} />
                    </td>
                    <td className="px-4 py-3.5 tabular-nums font-medium text-ink">
                      {formatMoney(proposal.budget, proposal.currency)}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-muted">
                      {formatRelativeTime(proposal.updated_at)}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        {proposal.share_token ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleCopyShareLink(proposal)}
                              className="rounded-md border border-border px-2 py-1 text-xs font-medium text-muted hover:bg-canvas hover:text-ink"
                              title="Copy private client link"
                            >
                              {copiedId === proposal.id ? (
                                <span className="inline-flex items-center gap-1 text-accent">
                                  <Check className="h-3.5 w-3.5" />
                                  Copied
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1">
                                  <Copy className="h-3.5 w-3.5" />
                                  Link
                                </span>
                              )}
                            </button>
                            <a
                              href={`/p/${proposal.share_token}`}
                              target="_blank"
                              rel="noreferrer"
                              className="rounded-md border border-border p-1.5 text-muted hover:bg-canvas hover:text-ink"
                              title="Open client approval page"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          </>
                        ) : null}

                        <Link
                          to={`/proposals/${proposal.id}`}
                          className="rounded-md border border-border px-2.5 py-1 text-xs font-medium text-ink hover:bg-canvas"
                        >
                          Open
                        </Link>

                        {proposal.status === 'draft' ? (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(proposal)}
                            className="rounded-md border border-border p-1.5 text-muted hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                            title="Delete draft proposal"
                            aria-label={`Delete draft ${proposal.title}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete draft proposal?"
        description={`"${deleteTarget?.title ?? ''}" will be permanently removed. Published or approved proposals cannot be deleted.`}
        confirmLabel="Delete draft"
        destructive
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
