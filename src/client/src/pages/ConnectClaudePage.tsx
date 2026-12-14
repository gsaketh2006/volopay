import { useEffect, useState } from 'react';
import { Check, CheckCircle2, Clock, Copy, KeyRound, Plug, Terminal } from 'lucide-react';
import { SkeletonBlock } from '../components/Skeleton';
import { api, type McpEndpointInfo } from '../lib/api';
import { formatDateTime } from '../lib/format';

const EXAMPLE_PROMPT =
  'Create a project proposal for Sunrise Dental Clinic to build an appointment booking application. The budget is INR 45000, duration is 30 days, and deliverables include patient appointment booking, an admin dashboard, and patient notifications. Include reasonable objectives and project exclusions. Save the proposal to ScopeDesk as a draft.';

const MCP_TOOLS = [
  {
    name: 'create_proposal',
    access: 'Writes Draft',
    description:
      'Validates structured scope, deliverables, exclusions, budget, and terms, then saves a new Draft proposal in ScopeDesk with source = Claude.',
  },
  {
    name: 'list_proposals',
    access: 'Read-only',
    description:
      'Lists workspace proposals and statuses so Claude can reference existing engagements or find draft IDs.',
  },
  {
    name: 'get_proposal',
    access: 'Read-only',
    description:
      'Fetches complete structured fields, revision history, and client feedback for a specific proposal ID.',
  },
  {
    name: 'update_proposal',
    access: 'Draft / Revision Only',
    description:
      'Updates editable fields of Draft or Changes Requested proposals. Blocked on Awaiting Approval and Approved proposals.',
  },
];

export function ConnectClaudePage() {
  const [info, setInfo] = useState<McpEndpointInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .getMcpStatus()
      .then((res) => {
        if (active) setInfo(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const endpointUrl = info?.endpoint_url || `${window.location.origin}/mcp`;

  async function copyText(text: string, which: 'url' | 'prompt') {
    await navigator.clipboard.writeText(text);
    if (which === 'url') {
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } else {
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 2000);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-ink">Connect Claude (MCP)</h1>
        <p className="mt-0.5 text-sm text-muted">
          Connect your external Claude account to ScopeDesk using the Model Context Protocol
          Streamable HTTP endpoint. ScopeDesk contains no internal AI models or LLM API keys.
        </p>
      </div>

      {/* Real MCP activity evidence card */}
      <section className="card p-5">
        {loading ? (
          <SkeletonBlock className="h-12 w-full" />
        ) : info?.has_activity ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="rounded-md border border-emerald-200 bg-emerald-50 p-2 text-emerald-700">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div>
                <div className="text-sm font-semibold text-ink">
                  MCP activity recorded ({info.total_mcp_events} event
                  {info.total_mcp_events === 1 ? '' : 's'})
                </div>
                <div className="mt-0.5 text-xs text-muted">
                  Latest: {info.last_event_summary}
                  {info.last_event_at ? ` · ${formatDateTime(info.last_event_at)}` : ''}
                </div>
              </div>
            </div>
            <div className="rounded-md border border-border bg-canvas px-3 py-1.5 text-xs font-medium text-ink">
              {info.claude_proposals_count} proposal{info.claude_proposals_count === 1 ? '' : 's'}{' '}
              created by Claude
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-3">
            <div className="rounded-md border border-border bg-canvas p-2 text-muted">
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-semibold text-ink">No MCP activity recorded yet</div>
              <p className="mt-0.5 text-xs text-muted">
                ScopeDesk only reports an active integration after a real MCP initialization or tool
                call reaches <code>/mcp</code>. Connect Claude using the endpoint and token below.
              </p>
            </div>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Endpoint & Auth */}
        <section className="card p-5 space-y-5">
          <div className="flex items-center gap-2">
            <Plug className="h-4 w-4 text-accent" />
            <h2 className="text-sm font-semibold text-ink">Remote MCP Endpoint</h2>
          </div>

          <div>
            <label className="field-label">Streamable HTTP URL</label>
            <div className="flex gap-2">
              <input
                type="text"
                readOnly
                value={endpointUrl}
                aria-label="MCP endpoint URL"
                className="input-field font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => copyText(endpointUrl, 'url')}
                className="btn-secondary shrink-0"
              >
                {copiedUrl ? <Check className="h-4 w-4 text-accent" /> : <Copy className="h-4 w-4" />}
                <span>{copiedUrl ? 'Copied' : 'Copy URL'}</span>
              </button>
            </div>
          </div>

          <div className="border-t border-border pt-4 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
              <KeyRound className="h-3.5 w-3.5 text-accent" />
              <span>Workspace Authentication</span>
            </div>
            <p className="text-xs leading-relaxed text-muted">
              ScopeDesk protects <code>/mcp</code> with your workspace{' '}
              <code>MCP_ACCESS_TOKEN</code> (not an AI API key). Configure Claude&apos;s custom
              connector or MCP client using either an HTTP header or the tokenized URL below:
            </p>
            <div className="rounded-md border border-border bg-canvas p-3 font-mono text-xs text-ink space-y-1">
              <div>Authorization: Bearer &lt;MCP_ACCESS_TOKEN&gt;</div>
              <div>X-ScopeDesk-Token: &lt;MCP_ACCESS_TOKEN&gt;</div>
              <div className="pt-1 text-muted">Or tokenized URL (for Claude.ai custom connectors):</div>
              <div className="break-all">{endpointUrl}/t/&lt;MCP_ACCESS_TOKEN&gt;</div>
              <div className="break-all">{endpointUrl}?token=&lt;MCP_ACCESS_TOKEN&gt;</div>
            </div>
          </div>

          <div className="border-t border-border pt-4 space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted">
              How Data Flows
            </div>
            <ol className="list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-muted">
              <li>You describe the project in Claude on your own Claude subscription.</li>
              <li>
                Claude structures scope, deliverables, exclusions, budget, and timeline and invokes{' '}
                <code>create_proposal</code> over HTTPS Streamable HTTP.
              </li>
              <li>ScopeDesk validates the payload with Zod and stores a persistent Draft.</li>
              <li>
                You review and refine the draft in ScopeDesk, then explicitly click{' '}
                <strong>Publish Proposal</strong>.
              </li>
              <li>
                Your client opens the private <code>/p/:shareToken</code> link and approves or
                requests changes without creating an account.
              </li>
            </ol>
          </div>
        </section>

        {/* Example prompt + tools */}
        <div className="space-y-6">
          <section className="card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4 text-accent" />
                <h2 className="text-sm font-semibold text-ink">Example Claude Prompt</h2>
              </div>
              <button
                type="button"
                onClick={() => copyText(EXAMPLE_PROMPT, 'prompt')}
                className="btn-secondary py-1.5 text-xs"
              >
                {copiedPrompt ? (
                  <Check className="h-3.5 w-3.5 text-accent" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedPrompt ? 'Copied' : 'Copy prompt'}</span>
              </button>
            </div>
            <p className="rounded-md border border-border bg-canvas p-3.5 text-xs leading-relaxed text-ink">
              &ldquo;{EXAMPLE_PROMPT}&rdquo;
            </p>
          </section>

          <section className="card p-5 space-y-3">
            <h2 className="text-sm font-semibold text-ink">Supported MCP Tools</h2>
            <div className="divide-y divide-border">
              {MCP_TOOLS.map((tool) => (
                <div key={tool.name} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <code className="text-xs font-semibold text-accent">{tool.name}</code>
                    <span className="rounded border border-border bg-canvas px-2 py-0.5 text-[11px] font-medium text-muted">
                      {tool.access}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-muted">{tool.description}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
