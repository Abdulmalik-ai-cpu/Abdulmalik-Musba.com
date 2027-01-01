'use client';

import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';

type Step = { name: 'credentials' } | { name: 'second-factor'; challengeToken: string };

const ERROR_COPY: Record<string, string> = {
  invalid_credentials: 'The email or password is not correct.',
  rate_limited: 'Too many attempts. Wait before trying again.',
  account_locked: 'This account is temporarily locked after repeated failures.',
  account_disabled: 'This account is disabled.',
  invalid_code: 'That code is not valid. Use the current code from your authenticator.',
  challenge_expired: 'The second-factor challenge expired. Start again.',
  csrf_rejected: 'The request did not come from this site.',
  security_not_configured: 'Authentication support is not configured on the server.',
  auth_provider_unavailable: 'Supabase Auth is temporarily unavailable. Try again shortly.',
  auth_provider_rejected: 'Supabase Auth rejected the server credential. Check the deployment.',
  auth_provider_rate_limited: 'Supabase Auth is rate limiting requests. Wait before trying again.',
  email_not_confirmed: 'The Supabase Auth email has not been confirmed.',
};

/** Two-step admin login (§34): password first, then the authenticator code when enrolled. */
export function LoginForm() {
  const router = useRouter();
  const [step, setStep] = useState<Step>({ name: 'credentials' });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submitCredentials = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);

    try {
      const response = await fetch('/api/v1/admin/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: String(form.get('email') ?? ''),
          password: String(form.get('password') ?? ''),
        }),
      });

      if (response.ok) {
        const payload = (await response.json()) as { status: string; challengeToken?: string };
        if (payload.status === 'mfa_required' && payload.challengeToken) {
          setStep({ name: 'second-factor', challengeToken: payload.challengeToken });
          return;
        }
        router.replace('/admin');
        router.refresh();
        return;
      }

      const failure = (await response.json().catch(() => ({}))) as { error?: string };
      setError(ERROR_COPY[failure.error ?? ''] ?? 'Sign-in failed.');
    } catch {
      setError('The server could not be reached.');
    } finally {
      setPending(false);
    }
  };

  const submitCode = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (step.name !== 'second-factor') return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);

    try {
      const response = await fetch('/api/v1/admin/auth/mfa', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          challengeToken: step.challengeToken,
          code: String(form.get('code') ?? '').replace(/\s/g, ''),
        }),
      });

      if (response.ok) {
        router.replace('/admin');
        router.refresh();
        return;
      }

      const failure = (await response.json().catch(() => ({}))) as { error?: string };
      setError(ERROR_COPY[failure.error ?? ''] ?? 'Verification failed.');
    } catch {
      setError('The server could not be reached.');
    } finally {
      setPending(false);
    }
  };

  return (
    <section className="auth-card">
      <h1>Sign in</h1>
      <p className="muted">
        One administrator account controls this portfolio. Access is protected by a password and,
        once enrolled, a time-based second factor.
      </p>

      {error ? (
        <p className="notice notice--bad" role="alert">
          {error}
        </p>
      ) : null}

      {step.name === 'credentials' ? (
        <form className="form" onSubmit={submitCredentials}>
          <label className="field">
            <span>Email</span>
            <input name="email" type="email" autoComplete="username" required maxLength={320} />
          </label>
          <label className="field">
            <span>Password</span>
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
              maxLength={200}
            />
          </label>
          <button className="button" type="submit" disabled={pending}>
            {pending ? 'Checking…' : 'Continue'}
          </button>
        </form>
      ) : (
        <form className="form" onSubmit={submitCode}>
          <label className="field">
            <span>Authenticator code</span>
            <input
              name="code"
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              autoComplete="one-time-code"
              required
              autoFocus
            />
          </label>
          <button className="button" type="submit" disabled={pending}>
            {pending ? 'Verifying…' : 'Verify and sign in'}
          </button>
        </form>
      )}

      <p className="small muted">
        Lost the password or the authenticator?{' '}
        <Link href="/admin/recover">Use a recovery token</Link>. Tokens are minted on the server by
        running <code>npm run auth:recover</code>.
      </p>
    </section>
  );
}
