import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import type { PublicProposalView } from '@shared/types';
import {
  AlertCircle,
  CheckCircle2,
  FileWarning,
  MessageSquareWarning,
  ShieldAlert,
} from 'lucide-react';
import { Logo } from '../components/Logo';
import { ProposalPreview } from '../components/ProposalPreview';
import { SkeletonBlock } from '../components/Skeleton';
import { ApiError, api } from '../lib/api';
import { formatDateTime } from '../lib/format';

export function PublicProposalPage() {
  const { shareToken } = useParams<{ shareToken: string }>();
  const [data, setData] = useState<PublicProposalView | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFoundError, setNotFoundError] = useState('');
  const [responderName, setResponderName] = useState('');
  const [feedback, setFeedback] = useState('');
  const [submitting, setSubmitting] = useState<'approved' | 'changes_requested' | null>(null);
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    if (!shareToken) {
      setNotFoundError('Missing proposal share token.');
      setLoading(false);
      return;
    }

    let active = true;
    api
      .getPublicProposal(shareToken)
      .then((res) => {
        if (active) {
          setData(res.proposal);
          setResponderName(res.proposal.snapshot.client_name || '');
        }
      })
      .catch((err) => {
        if (active) {
          setNotFoundError(
            err instanceof ApiError
              ? err.message
              : 'This proposal link is invalid or unavailable.'
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [shareToken]);

  async function handleDecision(decision: 'approved' | 'changes_requested') {
    if (!shareToken || !data) return;
    setSubmitError('');

    if (decision === 'changes_requested' && !feedback.trim()) {
      setSubmitError('Please describe the changes you are requesting before submitting.');
      return;
    }

    setSubmitting(decision);
    try {
      const res = await api.submitClientResponse(shareToken, {
        decision,
        feedback: feedback.trim(),
        responder_name: responderName.trim() || data.snapshot.client_name,
      });
      setData(res.view);
    } catch (err) {
      setSubmitError(
        err instanceof ApiError ? err.message : 'Unable to submit your response. Please try again.'
      );
    } finally {
      setSubmitting(null);
    }
  }

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Logo />
          <span className="text-xs font-medium text-muted">Client Scope Review</span>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 space-y-6">
        {loading ? (
          <div className="card p-8 space-y-4">
            <SkeletonBlock className="h-7 w-2/3" />
            <SkeletonBlock className="h-4 w-1/3" />
            <SkeletonBlock className="h-48 w-full" />
          </div>
        ) : notFoundError || !data ? (
          <div className="card p-10 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-border bg-canvas text-muted">
              <FileWarning className="h-5 w-5" />
            </div>
            <h1 className="mt-4 text-lg font-semibold text-ink">Proposal link unavailable</h1>
            <p className="mt-1.5 text-sm text-muted">
              {notFoundError || 'Please verify the private link with your service provider.'}
            </p>
          </div>
        ) : (
          <>
            <ProposalPreview
              proposal={data.snapshot}
              status={data.status}
              versionNumber={data.version_number}
              workspaceName={data.snapshot.workspace_name}
              publishedAt={data.published_at}
            />

            {/* Client Response Section */}
            <section className="card p-6 sm:p-8">
              {data.status === 'superseded' ? (
                <div className="flex items-start gap-3 text-sm">
                  <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-muted" />
                  <div>
                    <h2 className="font-semibold text-ink">Revision superseded</h2>
                    <p className="mt-1 text-muted">
                      A newer revision of this proposal is currently being prepared. Please request
                      the updated review link before approving.
                    </p>
                  </div>
                </div>
              ) : data.response ? (
                <div
                  className={`rounded-md border p-4 ${
                    data.response.decision === 'approved'
                      ? 'border-emerald-200 bg-emerald-50/70'
                      : 'border-orange-200 bg-orange-50/70'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    {data.response.decision === 'approved' ? (
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
                    ) : (
                      <MessageSquareWarning className="mt-0.5 h-5 w-5 shrink-0 text-orange-700" />
                    )}
                    <div>
                      <h2 className="text-sm font-semibold text-ink">
                        {data.response.decision === 'approved'
                          ? `Proposal Revision v${data.version_number} Approved`
                          : `Changes Requested on Revision v${data.version_number}`}
                      </h2>
                      <p className="mt-1 text-xs text-muted">
                        Recorded by <strong>{data.response.responder_name}</strong> on{' '}
                        {formatDateTime(data.response.responded_at)}
                      </p>
                      {data.response.feedback ? (
                        <p className="mt-2.5 rounded border border-border/60 bg-surface px-3 py-2 text-sm text-ink">
                          {data.response.feedback}
                        </p>
                      ) : null}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div>
                    <h2 className="text-base font-semibold text-ink">
                      Review &amp; Approve Scope (Revision v{data.version_number})
                    </h2>
                    <p className="mt-1 text-sm text-muted">
                      Confirm the scope, deliverables, budget, and timeline above, or request
                      specific adjustments.
                    </p>
                  </div>

                  {submitError ? (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{submitError}</span>
                    </div>
                  ) : null}

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="responder-name" className="field-label">
                        Your Name / Role
                      </label>
                      <input
                        id="responder-name"
                        type="text"
                        value={responderName}
                        onChange={(e) => setResponderName(e.target.value)}
                        placeholder="e.g., Dr. Ananya Rao, Clinic Director"
                        className="input-field"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="client-feedback" className="field-label">
                      Comments or Requested Changes (required when requesting changes)
                    </label>
                    <textarea
                      id="client-feedback"
                      rows={3}
                      value={feedback}
                      onChange={(e) => setFeedback(e.target.value)}
                      placeholder="Optional note on approval, or details on what needs to be adjusted..."
                      className="input-field"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      disabled={submitting !== null}
                      onClick={() => handleDecision('approved')}
                      className="btn-primary px-5 py-2.5"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>
                        {submitting === 'approved' ? 'Recording approval...' : 'Approve Proposal'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={submitting !== null}
                      onClick={() => handleDecision('changes_requested')}
                      className="btn-secondary px-4 py-2.5"
                    >
                      <MessageSquareWarning className="h-4 w-4 text-orange-600" />
                      <span>
                        {submitting === 'changes_requested'
                          ? 'Sending feedback...'
                          : 'Request Changes'}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              <p className="mt-5 border-t border-border pt-4 text-xs leading-relaxed text-muted">
                Note: ScopeDesk captures written scope confirmation and revision feedback for
                project workflow tracking. This approval record is not a legally verified
                electronic signature.
              </p>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
