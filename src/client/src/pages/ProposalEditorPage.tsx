import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useBlocker, useNavigate, useParams } from 'react-router-dom';
import type { ProposalContent, ProposalDetail, ScopeItem } from '@shared/types';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  GitBranch,
  Lock,
  MessageSquareWarning,
  Pencil,
  Plus,
  Save,
  Send,
  Trash2,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ProposalPreview } from '../components/ProposalPreview';
import { SkeletonBlock } from '../components/Skeleton';
import { DemoBadge, SourceBadge, StatusBadge } from '../components/StatusBadge';
import { ApiError, api } from '../lib/api';
import { formatDateTime } from '../lib/format';

function emptyForm(): ProposalContent {
  return {
    title: '',
    client_name: '',
    client_email: '',
    overview: '',
    objectives: [''],
    scope_items: [{ title: '', description: '' }],
    deliverables: [''],
    exclusions: [''],
    duration: '',
    budget: 0,
    currency: 'INR',
    payment_terms: '50% upfront on approval, 50% upon final delivery.',
    additional_terms: '',
  };
}

function toFormState(detail: ProposalDetail): ProposalContent {
  return {
    title: detail.title,
    client_name: detail.client_name,
    client_email: detail.client_email,
    overview: detail.overview,
    objectives: detail.objectives.length > 0 ? detail.objectives : [''],
    scope_items:
      detail.scope_items.length > 0
        ? detail.scope_items
        : [{ title: '', description: '' }],
    deliverables: detail.deliverables.length > 0 ? detail.deliverables : [''],
    exclusions: detail.exclusions.length > 0 ? detail.exclusions : [''],
    duration: detail.duration,
    budget: detail.budget,
    currency: detail.currency,
    payment_terms: detail.payment_terms,
    additional_terms: detail.additional_terms,
  };
}

function cleanPayload(form: ProposalContent): ProposalContent {
  return {
    ...form,
    title: form.title.trim(),
    client_name: form.client_name.trim(),
    client_email: form.client_email.trim(),
    overview: form.overview.trim(),
    objectives: form.objectives.map((s) => s.trim()).filter(Boolean),
    scope_items: form.scope_items
      .map((item) => ({
        title: item.title.trim(),
        description: item.description.trim(),
      }))
      .filter((item) => item.title.length > 0),
    deliverables: form.deliverables.map((s) => s.trim()).filter(Boolean),
    exclusions: form.exclusions.map((s) => s.trim()).filter(Boolean),
    duration: form.duration.trim(),
    budget: Number(form.budget),
    currency: form.currency.trim().toUpperCase(),
    payment_terms: form.payment_terms.trim(),
    additional_terms: form.additional_terms.trim(),
  };
}

export function ProposalEditorPage() {
  const { id } = useParams();
  const isNew = !id;
  const navigate = useNavigate();

  const [detail, setDetail] = useState<ProposalDetail | null>(null);
  const [form, setForm] = useState<ProposalContent>(emptyForm);
  const [savedSnapshot, setSavedSnapshot] = useState<string>(() => JSON.stringify(emptyForm()));
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [revising, setRevising] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [confirmReviseOpen, setConfirmReviseOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState<'edit' | 'preview'>('edit');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const skipBlockerRef = useRef(false);

  const loadProposal = useCallback(async (proposalId: string) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getProposal(proposalId);
      setDetail(res.proposal);
      const nextForm = toFormState(res.proposal);
      setForm(nextForm);
      setSavedSnapshot(JSON.stringify(nextForm));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load proposal');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    skipBlockerRef.current = false;
    if (id) {
      void loadProposal(id);
    } else {
      const blank = emptyForm();
      setDetail(null);
      setForm(blank);
      setSavedSnapshot(JSON.stringify(blank));
      setLoading(false);
    }
  }, [id, loadProposal]);

  const isLocked = Boolean(
    detail && (detail.status === 'approved' || detail.status === 'awaiting_approval')
  );

  const isDirty = useMemo(() => {
    if (isLocked) return false;
    return JSON.stringify(form) !== savedSnapshot;
  }, [form, savedSnapshot, isLocked]);

  // Warn on browser refresh / tab close when unsaved changes exist
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (!isDirty) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);

  // Warn on in-app route navigation when unsaved changes exist
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      !skipBlockerRef.current &&
      isDirty &&
      currentLocation.pathname !== nextLocation.pathname
  );

  function validateClientSide(cleaned: ProposalContent): string | null {
    if (cleaned.title.length < 3) return 'Proposal title must be at least 3 characters.';
    if (cleaned.client_name.length < 2) return 'Client name is required.';
    if (cleaned.overview.length < 10) return 'Project overview must be at least 10 characters.';
    if (cleaned.objectives.length === 0) return 'Add at least one project objective.';
    if (cleaned.scope_items.length === 0) return 'Add at least one scope item.';
    if (cleaned.deliverables.length === 0) return 'Add at least one deliverable.';
    if (!cleaned.duration) return 'Project duration is required.';
    if (!Number.isFinite(cleaned.budget) || cleaned.budget < 0) {
      return 'Budget must be a valid non-negative number.';
    }
    if (cleaned.payment_terms.length < 3) return 'Payment terms are required.';
    return null;
  }

  async function saveDraft(): Promise<string | null> {
    setError('');
    setNotice('');
    const cleaned = cleanPayload(form);
    const validationErr = validateClientSide(cleaned);
    if (validationErr) {
      setError(validationErr);
      return null;
    }

    setSaving(true);
    try {
      if (isNew) {
        const res = await api.createProposal(cleaned);
        skipBlockerRef.current = true;
        setSavedSnapshot(JSON.stringify(form));
        setNotice('Draft proposal saved.');
        navigate(`/proposals/${res.proposal.id}`, { replace: true });
        return res.proposal.id;
      } else if (id) {
        await api.updateProposal(id, cleaned);
        await loadProposal(id);
        setNotice('Draft changes saved.');
        return id;
      }
      return null;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save proposal');
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function handlePublish() {
    setError('');
    setNotice('');
    let targetId = id ?? null;

    if (isNew || isDirty) {
      targetId = await saveDraft();
      if (!targetId) return;
    }

    if (!targetId) return;
    setPublishing(true);
    try {
      const res = await api.publishProposal(targetId);
      await loadProposal(targetId);
      setNotice(
        `Proposal published (v${res.version.version_number}). Share the private client link below.`
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to publish proposal');
    } finally {
      setPublishing(false);
    }
  }

  async function handleCreateRevision() {
    if (!id) return;
    setRevising(true);
    setError('');
    setNotice('');
    try {
      await api.reviseProposal(id);
      setConfirmReviseOpen(false);
      await loadProposal(id);
      setNotice('New draft revision started. Edit the scope and publish when ready.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create revision');
      setConfirmReviseOpen(false);
    } finally {
      setRevising(false);
    }
  }

  async function handleDeleteDraft() {
    if (!id) return;
    setDeleting(true);
    try {
      await api.deleteProposal(id);
      setConfirmDeleteOpen(false);
      navigate('/proposals', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete draft');
      setConfirmDeleteOpen(false);
    } finally {
      setDeleting(false);
    }
  }

  async function copyShareLink() {
    if (!detail?.share_token) return;
    const url = `${window.location.origin}/p/${detail.share_token}`;
    await navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  }

  function updateListField(
    field: 'objectives' | 'deliverables' | 'exclusions',
    index: number,
    value: string
  ) {
    setForm((prev) => {
      const copy = [...prev[field]];
      copy[index] = value;
      return { ...prev, [field]: copy };
    });
  }

  function addListItem(field: 'objectives' | 'deliverables' | 'exclusions') {
    setForm((prev) => ({ ...prev, [field]: [...prev[field], ''] }));
  }

  function removeListItem(field: 'objectives' | 'deliverables' | 'exclusions', index: number) {
    setForm((prev) => {
      const next = prev[field].filter((_, i) => i !== index);
      return { ...prev, [field]: next.length > 0 ? next : [''] };
    });
  }

  function updateScopeItem(index: number, key: keyof ScopeItem, value: string) {
    setForm((prev) => {
      const next = prev.scope_items.map((item, i) =>
        i === index ? { ...item, [key]: value } : item
      );
      return { ...prev, scope_items: next };
    });
  }

  function addScopeItem() {
    setForm((prev) => ({
      ...prev,
      scope_items: [...prev.scope_items, { title: '', description: '' }],
    }));
  }

  function removeScopeItem(index: number) {
    setForm((prev) => {
      const next = prev.scope_items.filter((_, i) => i !== index);
      return {
        ...prev,
        scope_items: next.length > 0 ? next : [{ title: '', description: '' }],
      };
    });
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-8 w-64" />
        <SkeletonBlock className="h-96 w-full" />
      </div>
    );
  }

  const latestResponse = detail?.responses?.[0] ?? null;
  const shareUrl = detail?.share_token
    ? `${window.location.origin}/p/${detail.share_token}`
    : null;

  return (
    <div className="space-y-5">
      {/* Top action header */}
      <div className="flex flex-col gap-3 border-b border-border pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <Link
            to="/proposals"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to proposals</span>
          </Link>

          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-ink">
              {isNew ? 'New Proposal' : detail?.title || 'Proposal Editor'}
            </h1>
            {detail ? (
              <>
                <StatusBadge status={detail.status} />
                <SourceBadge source={detail.source} />
                {detail.is_demo ? <DemoBadge /> : null}
                <span className="rounded border border-border bg-surface px-2 py-0.5 text-xs text-muted">
                  v{detail.current_version_number}
                </span>
              </>
            ) : null}
            {isDirty ? (
              <span className="rounded bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                Unsaved changes
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {detail?.status === 'draft' ? (
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              className="btn-danger"
            >
              <Trash2 className="h-4 w-4" />
              <span>Delete Draft</span>
            </button>
          ) : null}

          {isLocked ? (
            <button
              type="button"
              onClick={() => setConfirmReviseOpen(true)}
              className="btn-primary"
            >
              <GitBranch className="h-4 w-4" />
              <span>Create New Revision</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={saveDraft}
                disabled={saving || publishing}
                className="btn-secondary"
              >
                <Save className="h-4 w-4" />
                <span>{saving ? 'Saving...' : 'Save Draft'}</span>
              </button>
              <button
                type="button"
                onClick={handlePublish}
                disabled={saving || publishing}
                className="btn-primary"
              >
                <Send className="h-4 w-4" />
                <span>
                  {publishing
                    ? 'Publishing...'
                    : detail?.status === 'changes_requested'
                      ? 'Publish Revision'
                      : 'Publish Proposal'}
                </span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Status & feedback banners */}
      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {notice ? (
        <div className="flex items-start gap-2.5 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      ) : null}

      {shareUrl && detail?.status === 'awaiting_approval' ? (
        <div className="card flex flex-col gap-3 border-amber-200 bg-amber-50/60 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <div className="text-sm font-medium text-ink">
                Published Revision v{detail.current_version_number} is live for client approval
              </div>
              <div className="mt-0.5 break-all text-xs text-muted">{shareUrl}</div>
              <div className="mt-1 text-xs text-muted">
                Published revisions are locked so the client reviews exact terms. Click &ldquo;Create
                New Revision&rdquo; to prepare a new draft.
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button type="button" onClick={copyShareLink} className="btn-secondary">
              {copiedLink ? <Check className="h-4 w-4 text-accent" /> : <Copy className="h-4 w-4" />}
              <span>{copiedLink ? 'Copied' : 'Copy Link'}</span>
            </button>
            <a
              href={shareUrl}
              target="_blank"
              rel="noreferrer"
              className="btn-secondary"
            >
              <ExternalLink className="h-4 w-4" />
              <span>Open</span>
            </a>
          </div>
        </div>
      ) : null}

      {detail?.status === 'approved' ? (
        <div className="card border-emerald-200 bg-emerald-50/60 p-4">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
            <div>
              <div className="text-sm font-semibold text-emerald-900">
                Approved by {latestResponse?.responder_name || detail.client_name}
                {latestResponse ? ` on ${formatDateTime(latestResponse.responded_at)}` : ''}
              </div>
              {latestResponse?.feedback ? (
                <p className="mt-1 text-sm text-emerald-900/80">
                  Client note: &ldquo;{latestResponse.feedback}&rdquo;
                </p>
              ) : null}
              <p className="mt-1 text-xs text-emerald-800/80">
                Approved scope is locked. Material changes require creating a new revision and
                fresh client approval.
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {detail?.status === 'changes_requested' && latestResponse ? (
        <div className="card border-orange-200 bg-orange-50/70 p-4">
          <div className="flex items-start gap-2.5">
            <MessageSquareWarning className="mt-0.5 h-4 w-4 shrink-0 text-orange-700" />
            <div>
              <div className="text-sm font-semibold text-orange-900">
                Changes requested by {latestResponse.responder_name} on{' '}
                {formatDateTime(latestResponse.responded_at)}
              </div>
              <p className="mt-1 text-sm text-orange-900">{latestResponse.feedback}</p>
              <p className="mt-1 text-xs text-orange-800/80">
                Update the fields below, save your draft, and publish a new revision for client
                review.
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {/* Mobile Edit/Preview toggle */}
      <div className="flex rounded-md border border-border bg-surface p-1 xl:hidden">
        <button
          type="button"
          onClick={() => setMobileTab('edit')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium ${
            mobileTab === 'edit' ? 'bg-accent text-white' : 'text-muted'
          }`}
        >
          <Pencil className="h-3.5 w-3.5" />
          <span>Structured Editor</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('preview')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium ${
            mobileTab === 'preview' ? 'bg-accent text-white' : 'text-muted'
          }`}
        >
          <Eye className="h-3.5 w-3.5" />
          <span>Live Preview</span>
        </button>
      </div>

      {/* Editor + Live Preview Grid */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Form column */}
        <div className={`space-y-5 xl:col-span-6 ${mobileTab === 'preview' ? 'hidden xl:block' : ''}`}>
          {/* Project basics */}
          <section className="card p-5 space-y-4">
            <h2 className="text-sm font-semibold text-ink">Project &amp; Client Details</h2>

            <div>
              <label htmlFor="prop-title" className="field-label">
                Proposal Title *
              </label>
              <input
                id="prop-title"
                type="text"
                disabled={isLocked}
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g., Patient Appointment Booking Application"
                className="input-field"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="prop-client-name" className="field-label">
                  Client Name *
                </label>
                <input
                  id="prop-client-name"
                  type="text"
                  disabled={isLocked}
                  value={form.client_name}
                  onChange={(e) => setForm({ ...form, client_name: e.target.value })}
                  placeholder="e.g., Sunrise Dental Clinic"
                  className="input-field"
                />
              </div>
              <div>
                <label htmlFor="prop-client-email" className="field-label">
                  Client Email (Optional)
                </label>
                <input
                  id="prop-client-email"
                  type="email"
                  disabled={isLocked}
                  value={form.client_email}
                  onChange={(e) => setForm({ ...form, client_email: e.target.value })}
                  placeholder="client@company.com"
                  className="input-field"
                />
              </div>
            </div>

            <div>
              <label htmlFor="prop-overview" className="field-label">
                Project Overview *
              </label>
              <textarea
                id="prop-overview"
                rows={4}
                disabled={isLocked}
                value={form.overview}
                onChange={(e) => setForm({ ...form, overview: e.target.value })}
                placeholder="Summarize the business goal, context, and proposed approach..."
                className="input-field"
              />
            </div>
          </section>

          {/* Objectives */}
          <section className="card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink">Project Objectives *</h2>
              {!isLocked ? (
                <button
                  type="button"
                  onClick={() => addListItem('objectives')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add objective</span>
                </button>
              ) : null}
            </div>

            <div className="space-y-2">
              {form.objectives.map((obj, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    disabled={isLocked}
                    value={obj}
                    onChange={(e) => updateListField('objectives', idx, e.target.value)}
                    placeholder={`Objective ${idx + 1}`}
                    aria-label={`Objective ${idx + 1}`}
                    className="input-field"
                  />
                  {!isLocked ? (
                    <button
                      type="button"
                      onClick={() => removeListItem('objectives', idx)}
                      className="rounded-md border border-border p-2 text-muted hover:bg-canvas hover:text-red-700"
                      aria-label={`Remove objective ${idx + 1}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          </section>

          {/* Scope of work */}
          <section className="card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink">Scope of Work *</h2>
              {!isLocked ? (
                <button
                  type="button"
                  onClick={addScopeItem}
                  className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add scope item</span>
                </button>
              ) : null}
            </div>

            <div className="space-y-3">
              {form.scope_items.map((item, idx) => (
                <div key={idx} className="rounded-md border border-border bg-canvas/50 p-3 space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      disabled={isLocked}
                      value={item.title}
                      onChange={(e) => updateScopeItem(idx, 'title', e.target.value)}
                      placeholder={`Workstream ${idx + 1} title`}
                      aria-label={`Scope item ${idx + 1} title`}
                      className="input-field"
                    />
                    {!isLocked ? (
                      <button
                        type="button"
                        onClick={() => removeScopeItem(idx)}
                        className="rounded-md border border-border bg-surface p-2 text-muted hover:bg-red-50 hover:text-red-700"
                        aria-label={`Remove scope item ${idx + 1}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>
                  <textarea
                    rows={2}
                    disabled={isLocked}
                    value={item.description}
                    onChange={(e) => updateScopeItem(idx, 'description', e.target.value)}
                    placeholder="Specific features, limits, or responsibilities included..."
                    aria-label={`Scope item ${idx + 1} description`}
                    className="input-field"
                  />
                </div>
              ))}
            </div>
          </section>

          {/* Deliverables & Exclusions */}
          <section className="card p-5 space-y-5">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-ink">Deliverables *</h2>
                {!isLocked ? (
                  <button
                    type="button"
                    onClick={() => addListItem('deliverables')}
                    className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add deliverable</span>
                  </button>
                ) : null}
              </div>
              {form.deliverables.map((item, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    disabled={isLocked}
                    value={item}
                    onChange={(e) => updateListField('deliverables', idx, e.target.value)}
                    placeholder={`Deliverable ${idx + 1}`}
                    aria-label={`Deliverable ${idx + 1}`}
                    className="input-field"
                  />
                  {!isLocked ? (
                    <button
                      type="button"
                      onClick={() => removeListItem('deliverables', idx)}
                      className="rounded-md border border-border p-2 text-muted hover:bg-canvas hover:text-red-700"
                      aria-label={`Remove deliverable ${idx + 1}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              ))}
            </div>

            <div className="border-t border-border pt-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-ink">Exclusions (Out of Scope)</h2>
                {!isLocked ? (
                  <button
                    type="button"
                    onClick={() => addListItem('exclusions')}
                    className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add exclusion</span>
                  </button>
                ) : null}
              </div>
              {form.exclusions.map((item, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    disabled={isLocked}
                    value={item}
                    onChange={(e) => updateListField('exclusions', idx, e.target.value)}
                    placeholder={`Exclusion ${idx + 1}`}
                    aria-label={`Exclusion ${idx + 1}`}
                    className="input-field"
                  />
                  {!isLocked ? (
                    <button
                      type="button"
                      onClick={() => removeListItem('exclusions', idx)}
                      className="rounded-md border border-border p-2 text-muted hover:bg-canvas hover:text-red-700"
                      aria-label={`Remove exclusion ${idx + 1}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          </section>

          {/* Commercial Terms */}
          <section className="card p-5 space-y-4">
            <h2 className="text-sm font-semibold text-ink">Timeline, Budget &amp; Terms</h2>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="prop-duration" className="field-label">
                  Duration *
                </label>
                <input
                  id="prop-duration"
                  type="text"
                  disabled={isLocked}
                  value={form.duration}
                  onChange={(e) => setForm({ ...form, duration: e.target.value })}
                  placeholder="e.g., 30 days"
                  className="input-field"
                />
              </div>

              <div>
                <label htmlFor="prop-budget" className="field-label">
                  Budget *
                </label>
                <input
                  id="prop-budget"
                  type="number"
                  min="0"
                  step="1"
                  disabled={isLocked}
                  value={form.budget}
                  onChange={(e) => setForm({ ...form, budget: Number(e.target.value) })}
                  className="input-field tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="prop-currency" className="field-label">
                  Currency *
                </label>
                <select
                  id="prop-currency"
                  disabled={isLocked}
                  value={form.currency}
                  onChange={(e) => setForm({ ...form, currency: e.target.value })}
                  className="input-field"
                >
                  <option value="INR">INR</option>
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="GBP">GBP</option>
                  <option value="SGD">SGD</option>
                  <option value="AUD">AUD</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="prop-payment-terms" className="field-label">
                Payment Terms *
              </label>
              <textarea
                id="prop-payment-terms"
                rows={2}
                disabled={isLocked}
                value={form.payment_terms}
                onChange={(e) => setForm({ ...form, payment_terms: e.target.value })}
                className="input-field"
              />
            </div>

            <div>
              <label htmlFor="prop-additional-terms" className="field-label">
                Additional Terms
              </label>
              <textarea
                id="prop-additional-terms"
                rows={3}
                disabled={isLocked}
                value={form.additional_terms}
                onChange={(e) => setForm({ ...form, additional_terms: e.target.value })}
                placeholder="Warranty window, assumptions, client sign-off responsibilities..."
                className="input-field"
              />
            </div>
          </section>
        </div>

        {/* Live Preview column */}
        <div className={`xl:col-span-6 ${mobileTab === 'edit' ? 'hidden xl:block' : ''}`}>
          <div className="xl:sticky xl:top-20 space-y-4">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                Live Client Preview
              </span>
              {shareUrl ? (
                <a
                  href={shareUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                >
                  <span>Open public view</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              ) : null}
            </div>

            <ProposalPreview
              proposal={cleanPayload(form)}
              status={detail?.status ?? 'draft'}
              versionNumber={detail?.current_version_number ?? 1}
            />

            {/* Revision history & activity for existing proposals */}
            {detail && (detail.versions.length > 0 || detail.activities.length > 0) ? (
              <div className="card p-4 space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Revision &amp; Activity History
                </h3>
                {detail.versions.length > 0 ? (
                  <div className="space-y-1.5">
                    {detail.versions.map((ver) => (
                      <div
                        key={ver.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded border border-border bg-canvas px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-ink">v{ver.version_number}</span>
                          <StatusBadge status={ver.status} />
                          <span className="text-muted">{formatDateTime(ver.published_at)}</span>
                        </div>
                        <a
                          href={`/p/${ver.share_token}`}
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium text-accent hover:underline"
                        >
                          View snapshot
                        </a>
                      </div>
                    ))}
                  </div>
                ) : null}

                <div className="divide-y divide-border">
                  {detail.activities.slice(0, 6).map((act) => (
                    <div key={act.id} className="py-2 text-xs">
                      <div className="font-medium text-ink">{act.summary}</div>
                      <div className="mt-0.5 text-[11px] text-muted">
                        {act.actor} · {formatDateTime(act.created_at)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Confirm delete draft */}
      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete draft proposal?"
        description="This permanently removes the draft proposal from ScopeDesk."
        confirmLabel="Delete draft"
        destructive
        busy={deleting}
        onConfirm={handleDeleteDraft}
        onCancel={() => setConfirmDeleteOpen(false)}
      />

      {/* Confirm new revision */}
      <ConfirmDialog
        open={confirmReviseOpen}
        title="Create a new revision?"
        description="Published and approved snapshots remain preserved in history. Starting a new revision moves the working copy back to Draft so you can edit and publish fresh terms for client approval."
        confirmLabel="Start new revision"
        busy={revising}
        onConfirm={handleCreateRevision}
        onCancel={() => setConfirmReviseOpen(false)}
      />

      {/* Confirm leaving with unsaved changes */}
      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title="Leave with unsaved changes?"
        description="You have edited fields in this proposal that have not been saved yet. Leaving now will discard those edits."
        confirmLabel="Discard and leave"
        cancelLabel="Stay on page"
        destructive
        onConfirm={() => blocker.proceed?.()}
        onCancel={() => blocker.reset?.()}
      />
    </div>
  );
}
