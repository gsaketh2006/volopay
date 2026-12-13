import { createContext, useContext, useEffect, useState } from 'react';
import {
  createBrowserRouter,
  Navigate,
  RouterProvider,
} from 'react-router-dom';
import type { AuthUser } from '@shared/types';
import { Layout } from './components/Layout';
import { api } from './lib/api';
import { ActivityPage } from './pages/ActivityPage';
import { ConnectClaudePage } from './pages/ConnectClaudePage';
import { DashboardPage } from './pages/DashboardPage';
import { LoginPage } from './pages/LoginPage';
import { ProposalEditorPage } from './pages/ProposalEditorPage';
import { ProposalsPage } from './pages/ProposalsPage';
import { PublicProposalPage } from './pages/PublicProposalPage';
import { SettingsPage } from './pages/SettingsPage';

interface AuthContextValue {
  user: AuthUser | null;
  authChecked: boolean;
  setUser: (user: AuthUser | null) => void;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  authChecked: false,
  setUser: () => {},
});

function LoadingScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas text-sm text-muted">
      Loading ScopeDesk...
    </div>
  );
}

function LoginRoute() {
  const { user, authChecked, setUser } = useContext(AuthContext);
  if (!authChecked) return <LoadingScreen />;
  if (user) return <Navigate to="/" replace />;
  return <LoginPage onSuccess={setUser} />;
}

function ProtectedShell() {
  const { user, authChecked, setUser } = useContext(AuthContext);
  if (!authChecked) return <LoadingScreen />;
  if (!user) return <Navigate to="/login" replace />;
  return <Layout user={user} onLogout={() => setUser(null)} />;
}

function SettingsRoute() {
  const { user } = useContext(AuthContext);
  if (!user) return null;
  return <SettingsPage user={user} />;
}

const router = createBrowserRouter([
  {
    path: '/p/:shareToken',
    element: <PublicProposalPage />,
  },
  {
    path: '/login',
    element: <LoginRoute />,
  },
  {
    path: '/',
    element: <ProtectedShell />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'proposals', element: <ProposalsPage /> },
      { path: 'proposals/new', element: <ProposalEditorPage /> },
      { path: 'proposals/:id', element: <ProposalEditorPage /> },
      { path: 'activity', element: <ActivityPage /> },
      { path: 'connect-claude', element: <ConnectClaudePage /> },
      { path: 'settings', element: <SettingsRoute /> },
    ],
  },
  {
    path: '*',
    element: <Navigate to="/" replace />,
  },
]);

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  useEffect(() => {
    if (window.location.pathname.startsWith('/p/')) {
      setAuthChecked(true);
      return;
    }
    let active = true;
    api
      .me()
      .then((res) => {
        if (active) setUser(res.user);
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setAuthChecked(true);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <AuthContext.Provider value={{ user, authChecked, setUser }}>
      <RouterProvider router={router} />
    </AuthContext.Provider>
  );
}
