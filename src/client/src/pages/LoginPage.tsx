import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import type { AuthUser } from '@shared/types';
import { Lock } from 'lucide-react';
import { Logo } from '../components/Logo';
import { ApiError, api } from '../lib/api';

interface LoginPageProps {
  onSuccess: (user: AuthUser) => void;
}

export function LoginPage({ onSuccess }: LoginPageProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.login(email, password);
      onSuccess(res.user);
      navigate('/', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to sign in right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col justify-center bg-canvas px-4 py-12">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-6 flex justify-center">
          <Logo />
        </div>

        <div className="card p-6 sm:p-8">
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted">
            <Lock className="h-3.5 w-3.5 text-accent" />
            <span>Workspace Sign In</span>
          </div>
          <h1 className="mt-2 text-xl font-semibold text-ink">Sign in to ScopeDesk</h1>
          <p className="mt-1 text-sm text-muted">
            Review Claude-generated drafts, edit project scope, and publish client approval links.
          </p>

          {error ? (
            <div
              role="alert"
              className="mt-4 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
            >
              {error}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label htmlFor="login-email" className="field-label">
                Email address
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="reviewer@scopedesk.demo"
                className="input-field"
              />
            </div>

            <div>
              <label htmlFor="login-password" className="field-label">
                Password
              </label>
              <input
                id="login-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter workspace password"
                className="input-field"
              />
            </div>

            <button type="submit" disabled={submitting} className="btn-primary w-full py-2.5">
              {submitting ? 'Signing in...' : 'Sign in'}
            </button>
          </form>

          <div className="mt-5 border-t border-border pt-4 text-xs leading-relaxed text-muted">
            Reviewer demo credentials are configured via server environment variables (
            <code>DEMO_USER_EMAIL</code> and <code>DEMO_USER_PASSWORD</code>) and provided in the
            assignment documentation.
          </div>
        </div>
      </div>
    </div>
  );
}
