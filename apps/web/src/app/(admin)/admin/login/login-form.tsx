'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useRef, useState, type FormEvent } from 'react';
import {
  AuthenticatorCodeInput,
  isCompleteCode,
} from '@/components/admin/authenticator-code-input';
import { PasswordField } from '@/components/admin/password-field';

type Step = { name: 'credentials' } | { name: 'second-factor'; challengeToken: string };

const ERROR_COPY: Record<string, string> = {
  invalid_credentials: 'The email or password is not correct.',
  rate_limited: 'Too many attempts. Wait before trying again.',
  account_locked: 'This account is temporarily locked after repeated failures.',
  account_disabled: 'This account is disabled.',
  invalid_code: 'That code is not valid or was already used. Use the current code from your app.',
  challenge_expired: 'The second-factor step timed out. Enter your password again.',
  csrf_rejected: 'The request did not come from this site.',
  security_not_configured: 'Authentication support is not configured on the server.',
  auth_provider_unavailable: 'Supabase Auth is temporarily unavailable. Try again shortly.',
  auth_provider_rejected: 'Supabase Auth rejected the server credential. Check the deployment.',
  auth_provider_rate_limited: 'Supabase Auth is rate limiting requests. Wait before trying again.',
  email_not_confirmed: 'The Supabase Auth email has not been confirmed.',
};

/** Where a signed-in administrator lands. The portal layout validates the session on arrival. */
const PORTAL_PATH = '/admin';

async function postJson(path: string, body: unknown): Promise<{ ok: boolean; payload: unknown }> {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({}));
  return { ok: response.ok, payload };
}

/** Two-step admin login (§34): password first, then the authenticator code when enrolled. */
export function LoginForm() {
  const router = useRouter();
  const [step, setStep] = useState<Step>({ name: 'credentials' });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [email, setEmail] = useState('');
  // A ref, not state: a second click can arrive before React re-renders the disabled button.
  const inFlight = useRef(false);

  const finish = useCallback((): void => {
    // `replace` alone fetches the portal; a following `refresh()` would fetch it a second time.
    router.replace(PORTAL_PATH);
  }, [router]);

  const onCredentials = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (inFlight.current) return;

    const form = new FormData(event.currentTarget);
    setEmail(String(form.get('email') ?? ''));
    inFlight.current = true;
    setPending(true);
    setError(null);

    try {
      const { ok, payload } = await postJson('/api/v1/admin/auth/login', {
        email: String(form.get('email') ?? ''),
        password: String(form.get('password') ?? ''),
      });

      if (ok) {
        const result = payload as { status?: string; challengeToken?: string };
        if (result.status === 'mfa_required' && result.challengeToken) {
          setStep({ name: 'second-factor', challengeToken: result.challengeToken });
          return;
        }
        finish();
        return;
      }

      setError(ERROR_COPY[(payload as { error?: string }).error ?? ''] ?? 'Sign-in failed.');
    } catch {
      setError('The server could not be reached.');
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  };

  const onCode = useCallback(
    async (submitted: string): Promise<void> => {
      if (step.name !== 'second-factor' || inFlight.current || !isCompleteCode(submitted)) return;

      inFlight.current = true;
      setPending(true);
      setError(null);

      try {
        const { ok, payload } = await postJson('/api/v1/admin/auth/mfa', {
          challengeToken: step.challengeToken,
          code: submitted,
        });

        if (ok) {
          finish();
          return;
        }

        const failure = payload as { error?: string; retryAfterSeconds?: number };
        if (failure.error === 'challenge_expired') {
          setStep({ name: 'credentials' });
          setCode('');
        }
        if (failure.error === 'rate_limited' && failure.retryAfterSeconds) {
          setError(`Too many attempts. Try again in ${failure.retryAfterSeconds} seconds.`);
          return;
        }
        setError(ERROR_COPY[failure.error ?? ''] ?? 'Verification failed.');
        // Clear the boxes so the next code can be typed straight away.
        setCode('');
      } catch {
        setError('The server could not be reached.');
        setCode('');
      } finally {
        inFlight.current = false;
        setPending(false);
      }
    },
    [finish, step],
  );

  const submitCode = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    void onCode(code);
  };

  return (
    <section className="auth-card">
      <p className="auth-card__eyebrow">Super Admin</p>
      <h1 className="auth-card__title">Sign in</h1>
      <p className="auth-card__intro">
        One administrator account controls this portfolio. Access is protected by a password and,
        once enrolled, a time-based second factor.
      </p>

      <div aria-live="polite" aria-atomic="true">
        {error ? (
          <p className="notice notice--bad" role="alert">
            {error}
          </p>
        ) : null}
      </div>

      {step.name === 'credentials' ? (
        <form className="form form--auth" onSubmit={onCredentials} aria-busy={pending}>
          <label className="field">
            <span>Email</span>
            <input
              name="email"
              type="email"
              defaultValue={email}
              autoComplete="username"
              required
              maxLength={320}
              spellCheck={false}
              autoCapitalize="none"
              disabled={pending}
            />
          </label>
          <PasswordField name="password" disabled={pending} />
          <button className="button" type="submit" disabled={pending}>
            {pending ? 'Checking…' : 'Continue'}
          </button>
        </form>
      ) : (
        <form className="form form--auth" onSubmit={submitCode} aria-busy={pending}>
          <AuthenticatorCodeInput
            value={code}
            onChange={setCode}
            onComplete={(next) => void onCode(next)}
            disabled={pending}
            invalid={error !== null}
            autoFocus
            describedBy="authenticator-code-hint"
          />
          <p className="small muted" id="authenticator-code-hint">
            The code changes every 30 seconds. Typing all six digits signs you in automatically.
          </p>
          <button className="button" type="submit" disabled={pending || !isCompleteCode(code)}>
            {pending ? 'Verifying…' : 'Verify and sign in'}
          </button>
        </form>
      )}

      <div className="auth-card__footer">
        <p className="small muted">
          Lost the password or the authenticator?{' '}
          <Link href="/admin/recover">Use a recovery token</Link>.
        </p>
        <p className="small muted">
          Tokens are minted on the server by running <code>npm run auth:recover</code>.
        </p>
      </div>
    </section>
  );
}
