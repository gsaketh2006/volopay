import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ActivityLog } from '@shared/types';
import { Bot, CheckCircle2, FileEdit, Globe, MessageSquareWarning, User } from 'lucide-react';
import { SkeletonBlock } from '../components/Skeleton';
import { api } from '../lib/api';
import { formatDateTime } from '../lib/format';

function ActivityIcon({ eventType, source }: { eventType: string; source: string }) {
  if (eventType === 'client_approved_proposal') {
    return <CheckCircle2 className="h-4 w-4 text-emerald-600" />;
  }
  if (eventType === 'client_requested_changes') {
    return <MessageSquareWarning className="h-4 w-4 text-orange-600" />;
  }
  if (eventType === 'proposal_published') {
    return <Globe className="h-4 w-4 text-amber-600" />;
  }
  if (source === 'Claude') {
    return <Bot className="h-4 w-4 text-accent" />;
  }
  if (eventType === 'proposal_edited') {
    return <FileEdit className="h-4 w-4 text-muted" />;
  }
  return <User className="h-4 w-4 text-muted" />;
}

export function ActivityPage() {
  const [activities, setActivities] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api
      .getActivity(100)
      .then((res) => {
        if (active) setActivities(res.activities);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load activity');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-ink">Activity</h1>
        <p className="mt-0.5 text-sm text-muted">
          Chronological audit log of Claude MCP tool actions, edits, publications, and client decisions.
        </p>
      </div>

      {error ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <div className="card divide-y divide-border">
        {loading ? (
          <div className="p-5 space-y-3">
            <SkeletonBlock className="h-12 w-full" />
            <SkeletonBlock className="h-12 w-full" />
            <SkeletonBlock className="h-12 w-full" />
          </div>
        ) : activities.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted">No recorded events yet.</div>
        ) : (
          activities.map((item) => (
            <div
              key={item.id}
              className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3">
                <div className="mt-0.5 rounded-md border border-border bg-canvas p-1.5">
                  <ActivityIcon eventType={item.event_type} source={item.source} />
                </div>
                <div>
                  <div className="text-sm font-medium text-ink">{item.summary}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                    <span>Actor: {item.actor}</span>
                    <span>·</span>
                    <span>Source: {item.source}</span>
                    {item.proposal_id ? (
                      <>
                        <span>·</span>
                        <Link
                          to={`/proposals/${item.proposal_id}`}
                          className="font-medium text-accent hover:underline"
                        >
                          {item.proposal_title || 'View proposal'}
                        </Link>
                      </>
                    ) : null}
                  </div>
                </div>
              </div>
              <div className="shrink-0 text-xs tabular-nums text-muted">
                {formatDateTime(item.created_at)}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
