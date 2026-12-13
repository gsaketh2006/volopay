import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { DashboardSummary } from '@shared/types';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  FileEdit,
  FileText,
  Plug,
  Plus,
} from 'lucide-react';
import { DashboardSkeleton } from '../components/Skeleton';
import { DemoBadge, SourceBadge, StatusBadge } from '../components/StatusBadge';
import { api } from '../lib/api';
import { formatMoney, formatRelativeTime } from '../lib/format';

export function DashboardPage() {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api
      .getDashboard()
      .then((summary) => {
        if (active) setData(summary);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load dashboard');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) return <DashboardSkeleton />;

  if (error || !data) {
    return (
      <div className="card p-6 text-sm text-red-700">
        {error || 'Unable to load dashboard summary.'}
      </div>
    );
  }

  const primaryApprovedTotal =
    data.approved_totals_by_currency.length > 0
      ? data.approved_totals_by_currency
          .map((item) => formatMoney(item.total, item.currency))
          .join(' + ')
      : formatMoney(0, 'INR');

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink">Overview</h1>
          <p className="mt-0.5 text-sm text-muted">
            Live proposal pipeline and client approval status from your database.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link to="/connect-claude" className="btn-secondary">
            <Plug className="h-4 w-4 text-accent" />
            <span>Connect Claude</span>
          </Link>
          <Link to="/proposals/new" className="btn-primary">
            <Plus className="h-4 w-4" />
            <span>New Proposal</span>
          </Link>
        </div>
      </div>

      {/* Stats grid */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="card p-4">
          <div className="flex items-center justify-between text-xs font-medium text-muted">
            <span>Total proposals</span>
            <FileText className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-2 text-2xl font-semibold tabular-nums text-ink">
            {data.counts.total}
          </div>
        </div>

        <div className="card p-4">
          <div className="flex items-center justify-between text-xs font-medium text-muted">
            <span>Draft proposals</span>
            <FileEdit className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-2 text-2xl font-semibold tabular-nums text-ink">
            {data.counts.draft}
          </div>
        </div>

        <div className="card p-4">
          <div className="flex items-center justify-between text-xs font-medium text-muted">
            <span>Awaiting approval</span>
            <Clock className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl font-semibold tabular-nums text-ink">
            {data.counts.awaiting_approval}
          </div>
        </div>

        <div className="card p-4">
          <div className="flex items-center justify-between text-xs font-medium text-muted">
            <span>Approved proposals</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-semibold tabular-nums text-ink">
            {data.counts.approved}
          </div>
        </div>

        <div className="card p-4">
          <div className="text-xs font-medium text-muted">Approved project value</div>
          <div className="mt-2 text-lg font-semibold tabular-nums text-accent sm:text-xl">
            {primaryApprovedTotal}
          </div>
        </div>
      </section>

      {/* Main grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Recent proposals */}
        <section className="card lg:col-span-2">
          <div className="flex items-center justify-between border-b border-border px-5 py-4">
            <h2 className="text-sm font-semibold text-ink">Recent proposals</h2>
            <Link
              to="/proposals"
              className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
            >
              <span>View all</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {data.recent_proposals.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-ink">No proposals yet</p>
              <p className="mt-1 text-sm text-muted">
                Create a proposal manually or connect Claude via MCP to draft one from chat.
              </p>
              <div className="mt-4 flex justify-center gap-2.5">
                <Link to="/proposals/new" className="btn-primary">
                  New Proposal
                </Link>
                <Link to="/connect-claude" className="btn-secondary">
                  Connect Claude
                </Link>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {data.recent_proposals.map((proposal) => (
                <Link
                  key={proposal.id}
                  to={`/proposals/${proposal.id}`}
                  className="flex flex-col gap-2 px-5 py-3.5 transition-colors hover:bg-canvas sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium text-ink">
                        {proposal.title}
                      </span>
                      {proposal.is_demo ? <DemoBadge /> : null}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                      <span>{proposal.client_name}</span>
                      <span>·</span>
                      <span className="tabular-nums font-medium text-ink">
                        {formatMoney(proposal.budget, proposal.currency)}
                      </span>
                      <span>·</span>
                      <span>{formatRelativeTime(proposal.updated_at)}</span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <SourceBadge source={proposal.source} />
                    <StatusBadge status={proposal.status} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* Recent activity */}
        <section className="card">
          <div className="flex items-center justify-between border-b border-border px-5 py-4">
            <h2 className="text-sm font-semibold text-ink">Recent activity</h2>
            <Link
              to="/activity"
              className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
            >
              <span>Timeline</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {data.recent_activity.length === 0 ? (
            <div className="p-6 text-sm text-muted">No recorded activity yet.</div>
          ) : (
            <div className="divide-y divide-border">
              {data.recent_activity.map((event) => (
                <div key={event.id} className="px-5 py-3">
                  <div className="text-xs font-medium text-ink">{event.summary}</div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-muted">
                    <span>
                      {event.source} · {event.actor}
                    </span>
                    <span>{formatRelativeTime(event.created_at)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
