import type { ProposalContent, ProposalVersionStatus } from '@shared/types';
import { Calendar, CheckCircle2, CreditCard, FileText, MinusCircle } from 'lucide-react';
import { formatMoney } from '../lib/format';
import { StatusBadge } from './StatusBadge';

interface ProposalPreviewProps {
  proposal: ProposalContent;
  status?: ProposalVersionStatus;
  versionNumber?: number;
  workspaceName?: string;
  publishedAt?: string;
}

export function ProposalPreview({
  proposal,
  status,
  versionNumber,
  workspaceName,
  publishedAt,
}: ProposalPreviewProps) {
  return (
    <article className="rounded-lg border border-border bg-surface p-6 sm:p-8">
      <header className="border-b border-border pb-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium uppercase tracking-wider text-muted">
            {workspaceName ? `Prepared by ${workspaceName}` : 'Project Scope Proposal'}
          </span>
          <div className="flex items-center gap-2">
            {versionNumber ? (
              <span className="rounded border border-border bg-canvas px-2 py-0.5 text-xs font-medium text-muted">
                Revision v{versionNumber}
              </span>
            ) : null}
            {status ? <StatusBadge status={status} /> : null}
          </div>
        </div>

        <h2 className="mt-3 text-xl font-semibold tracking-tight text-ink sm:text-2xl">
          {proposal.title.trim() || 'Untitled Proposal'}
        </h2>

        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted">
          <span>
            Client:{' '}
            <strong className="font-medium text-ink">
              {proposal.client_name.trim() || 'Not specified'}
            </strong>
          </span>
          {proposal.client_email?.trim() ? <span>{proposal.client_email}</span> : null}
          {publishedAt ? (
            <span>Published {new Date(publishedAt).toLocaleDateString()}</span>
          ) : null}
        </div>
      </header>

      {/* Commercial summary strip */}
      <div className="mt-6 grid grid-cols-1 gap-3 rounded-md border border-border bg-canvas p-4 sm:grid-cols-3">
        <div className="flex items-start gap-2.5">
          <CreditCard className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
          <div>
            <div className="text-xs font-medium text-muted">Project Budget</div>
            <div className="mt-0.5 text-sm font-semibold tabular-nums text-ink">
              {formatMoney(Number(proposal.budget) || 0, proposal.currency)}
            </div>
          </div>
        </div>
        <div className="flex items-start gap-2.5">
          <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
          <div>
            <div className="text-xs font-medium text-muted">Estimated Timeline</div>
            <div className="mt-0.5 text-sm font-semibold text-ink">
              {proposal.duration.trim() || 'TBD'}
            </div>
          </div>
        </div>
        <div className="flex items-start gap-2.5">
          <FileText className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
          <div>
            <div className="text-xs font-medium text-muted">Currency</div>
            <div className="mt-0.5 text-sm font-semibold text-ink">
              {proposal.currency || 'INR'}
            </div>
          </div>
        </div>
      </div>

      {/* Overview */}
      <section className="mt-6">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
          Project Overview
        </h3>
        <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink">
          {proposal.overview.trim() || 'Add a project overview to describe the engagement.'}
        </p>
      </section>

      {/* Objectives */}
      <section className="mt-6">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
          Project Objectives
        </h3>
        {proposal.objectives.length > 0 ? (
          <ul className="mt-2 space-y-1.5 text-sm text-ink">
            {proposal.objectives.map((obj, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                <span>{obj}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted">No objectives added yet.</p>
        )}
      </section>

      {/* Scope of Work */}
      <section className="mt-6">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
          Scope of Work
        </h3>
        {proposal.scope_items.length > 0 ? (
          <div className="mt-2.5 space-y-2.5">
            {proposal.scope_items.map((item, idx) => (
              <div
                key={idx}
                className="rounded-md border border-border bg-canvas/60 px-3.5 py-2.5"
              >
                <div className="text-sm font-medium text-ink">
                  {idx + 1}. {item.title || 'Untitled scope item'}
                </div>
                {item.description ? (
                  <p className="mt-1 text-xs leading-relaxed text-muted">{item.description}</p>
                ) : null}
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-2 text-sm text-muted">No scope items added yet.</p>
        )}
      </section>

      {/* Deliverables & Exclusions */}
      <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2">
        <section>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
            Deliverables
          </h3>
          {proposal.deliverables.length > 0 ? (
            <ul className="mt-2.5 space-y-2 text-sm text-ink">
              {proposal.deliverables.map((del, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <span>{del}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted">No deliverables specified.</p>
          )}
        </section>

        <section>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
            Out of Scope / Exclusions
          </h3>
          {proposal.exclusions.length > 0 ? (
            <ul className="mt-2.5 space-y-2 text-sm text-muted">
              {proposal.exclusions.map((exc, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <MinusCircle className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                  <span>{exc}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted">None listed.</p>
          )}
        </section>
      </div>

      {/* Payment & Additional Terms */}
      <section className="mt-6 border-t border-border pt-5 space-y-4">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
            Payment Terms
          </h3>
          <p className="mt-1.5 whitespace-pre-line text-sm text-ink">
            {proposal.payment_terms.trim() || 'Not specified'}
          </p>
        </div>

        {proposal.additional_terms?.trim() ? (
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
              Additional Terms
            </h3>
            <p className="mt-1.5 whitespace-pre-line text-sm text-muted">
              {proposal.additional_terms}
            </p>
          </div>
        ) : null}
      </section>
    </article>
  );
}
