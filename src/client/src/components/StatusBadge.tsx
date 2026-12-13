import type { ProposalSource, ProposalVersionStatus } from '@shared/types';
import { Bot, User } from 'lucide-react';

const STATUS_META: Record<
  ProposalVersionStatus,
  { label: string; classes: string; dot: string }
> = {
  draft: {
    label: 'Draft',
    classes: 'border-slate-200 bg-slate-100 text-slate-700',
    dot: 'bg-slate-400',
  },
  awaiting_approval: {
    label: 'Awaiting approval',
    classes: 'border-amber-200 bg-amber-50 text-amber-800',
    dot: 'bg-amber-500',
  },
  changes_requested: {
    label: 'Changes requested',
    classes: 'border-orange-200 bg-orange-50 text-orange-800',
    dot: 'bg-orange-500',
  },
  approved: {
    label: 'Approved',
    classes: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    dot: 'bg-emerald-600',
  },
  superseded: {
    label: 'Superseded',
    classes: 'border-slate-200 bg-slate-50 text-slate-500',
    dot: 'bg-slate-400',
  },
};

export function StatusBadge({ status }: { status: ProposalVersionStatus }) {
  const meta = STATUS_META[status] ?? STATUS_META.draft;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium ${meta.classes}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
      {meta.label}
    </span>
  );
}

export function SourceBadge({ source }: { source: ProposalSource }) {
  const isClaude = source === 'Claude';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium ${
        isClaude
          ? 'border-teal-200 bg-teal-50 text-teal-800'
          : 'border-border bg-canvas text-muted'
      }`}
    >
      {isClaude ? <Bot className="h-3 w-3" /> : <User className="h-3 w-3" />}
      {source}
    </span>
  );
}

export function DemoBadge() {
  return (
    <span className="inline-flex items-center rounded-md border border-border bg-canvas px-1.5 py-0.5 text-[11px] font-medium text-muted">
      Demo
    </span>
  );
}
