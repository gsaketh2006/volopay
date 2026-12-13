import type { AuthUser } from '@shared/types';
import { Cpu, ShieldCheck } from 'lucide-react';

export function SettingsPage({ user }: { user: AuthUser }) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-ink">Settings</h1>
        <p className="mt-0.5 text-sm text-muted">
          Workspace identity, MCP security boundaries, and MVP scope details.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="card p-5 space-y-4">
          <h2 className="text-sm font-semibold text-ink">Workspace Profile</h2>
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-muted">
                Workspace Name
              </dt>
              <dd className="mt-0.5 font-medium text-ink">{user.workspace_name}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-muted">
                Reviewer Name
              </dt>
              <dd className="mt-0.5 font-medium text-ink">{user.name}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-muted">
                Reviewer Email
              </dt>
              <dd className="mt-0.5 font-medium text-ink">{user.email}</dd>
            </div>
          </dl>
        </section>

        <section className="card p-5 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-accent" />
            <h2 className="text-sm font-semibold text-ink">Security &amp; Boundaries</h2>
          </div>
          <ul className="space-y-2.5 text-xs leading-relaxed text-muted">
            <li>
              <strong className="text-ink">Zero Internal AI:</strong> ScopeDesk runs no LLMs, AI
              SDKs, or inference keys inside the application. All drafting intelligence happens
              externally in the customer&apos;s Claude session.
            </li>
            <li>
              <strong className="text-ink">Human-Controlled Publishing:</strong> Claude MCP tools
              can only create and update drafts. Publishing and client approvals require explicit
              human actions.
            </li>
            <li>
              <strong className="text-ink">Immutable Published Revisions:</strong> Client share
              links render frozen snapshots from <code>proposal_versions</code>. Approved terms
              cannot be silently modified without starting a new revision.
            </li>
            <li>
              <strong className="text-ink">MVP Scope:</strong> This single-workspace MVP uses
              environment-configured demo credentials and a workspace MCP access token. Multi-tenant
              OAuth, team roles, and subscription billing are planned post-MVP improvements.
            </li>
          </ul>
          <div className="flex items-center gap-2 rounded-md border border-border bg-canvas px-3 py-2 text-xs text-muted">
            <Cpu className="h-4 w-4 shrink-0 text-accent" />
            <span>AI inference cost to ScopeDesk: ₹0</span>
          </div>
        </section>
      </div>
    </div>
  );
}
