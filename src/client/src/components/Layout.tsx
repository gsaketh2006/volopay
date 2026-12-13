import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import type { AuthUser } from '@shared/types';
import {
  Activity,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Plug,
  Plus,
  Settings,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { Logo } from './Logo';

interface LayoutProps {
  user: AuthUser;
  onLogout: () => void;
}

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/proposals', label: 'Proposals', icon: FileText, end: false },
  { to: '/activity', label: 'Activity', icon: Activity, end: false },
  { to: '/connect-claude', label: 'Connect Claude', icon: Plug, end: false },
  { to: '/settings', label: 'Settings', icon: Settings, end: false },
];

export function Layout({ user, onLogout }: LayoutProps) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const navigate = useNavigate();

  async function handleLogout() {
    try {
      await api.logout();
    } finally {
      onLogout();
      navigate('/login');
    }
  }

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between">
      <div>
        <div className="flex h-14 items-center justify-between border-b border-border px-4">
          <Link to="/" onClick={() => setMobileNavOpen(false)}>
            <Logo />
          </Link>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="rounded-md p-1 text-muted hover:bg-canvas lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="space-y-1 px-3 py-4" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileNavOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-accent-soft text-accent'
                      : 'text-muted hover:bg-canvas hover:text-ink'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-border p-3">
        <div className="rounded-md bg-canvas px-3 py-2.5">
          <div className="truncate text-xs font-medium text-ink">{user.name}</div>
          <div className="truncate text-[11px] text-muted">{user.workspace_name}</div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="mt-2 flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-muted transition-colors hover:bg-canvas hover:text-ink"
        >
          <LogOut className="h-4 w-4" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-canvas text-ink lg:flex">
      {/* Desktop sidebar */}
      <aside className="hidden w-60 shrink-0 border-r border-border bg-surface lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-50 w-64 border-r border-border bg-surface">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-border bg-surface px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="shrink-0 rounded-md border border-border p-1.5 text-muted hover:bg-canvas hover:text-ink lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="truncate text-sm font-medium text-muted">{user.workspace_name}</div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <Link to="/connect-claude" className="btn-secondary hidden whitespace-nowrap sm:inline-flex">
              <Plug className="h-4 w-4 text-accent" />
              <span>Connect Claude</span>
            </Link>
            <Link to="/proposals/new" className="btn-primary whitespace-nowrap">
              <Plus className="h-4 w-4" />
              <span>New Proposal</span>
            </Link>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
