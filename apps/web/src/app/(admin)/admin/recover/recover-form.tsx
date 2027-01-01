'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';

const ERROR_COPY: Record<string, string> = {
  invalid_recovery_token: 'That recovery token is unknown, already used or expired.',
  weak_password: 'The new password does not meet the policy.',
  csrf_rejected: 'The request did not come from this site.',
  auth_provider_unavailable: 'Supabase Auth is temporarily unavailable. Try again shortly.',
  auth_provider_rejected: 'Supabase Auth rejected the server credential. Check the deployment.',
  auth_provider_rate_limited: 'Supabase Auth is rate limiting requests. Wait before trying again.',
};

/**
 * Completes recovery (§114). The token is typed by the owner, never carried in a URL, so it does
 * not leak through browser history, referrers or server access logs.
 */
export function RecoverForm() {
  const [pending, setPending] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const [done, setDone] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setProblems([]);

    try {
      const response = await fetch('/api/v1/admin/auth/recovery', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          token: String(form.get('token') ?? '').trim(),
          newPassword: String(form.get('newPassword') ?? ''),
        }),
      });

      if (response.ok) {
        setDone(true);
        return;
      }

      const failure = (await response.json().catch(() => ({}))) as {
        error?: string;
        problems?: string[];
      };
      setProblems(failure.problems ?? [ERROR_COPY[failure.error ?? ''] ?? 'Recovery failed.']);
    } catch {
      setProblems(['The server could not be reached.']);
    } finally {
      setPending(false);
    }
  };

  if (done) {
    return (
      <section className="auth-card">
        <h1>Password reset</h1>
        <p className="notice notice--ok">
          The password was changed and every other session was revoked.
        </p>
        <Link className="button" href="/admin/login">
          Sign in
        </Link>
      </section>
    );
  }

  return (
    <section className="auth-card">
      <h1>Recover access</h1>
      <p className="muted">
        Run <code>npm run auth:recover</code> on the server to mint a single-use token, then enter
        it here with a new password. The token expires in 30 minutes and works once.
      </p>

      {problems.length > 0 ? (
        <ul className="notice notice--bad" role="alert">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      ) : null}

      <form className="form" onSubmit={submit}>
        <label className="field">
          <span>Recovery token</span>
          <input
            name="token"
            type="password"
            required
            minLength={20}
            maxLength={200}
            autoComplete="one-time-code"
          />
        </label>
        <label className="field">
          <span>New password</span>
          <input
            name="newPassword"
            type="password"
            required
            minLength={12}
            maxLength={200}
            autoComplete="new-password"
          />
        </label>
        <button className="button" type="submit" disabled={pending}>
          {pending ? 'Resetting…' : 'Reset password'}
        </button>
      </form>

      <p className="small muted">
        <Link href="/admin/login">Back to sign in</Link>
      </p>
    </section>
  );
}
