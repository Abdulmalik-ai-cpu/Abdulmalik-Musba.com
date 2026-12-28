'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

export interface SessionSummary {
  id: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  userAgent: string | null;
  current: boolean;
}

interface EnrolmentState {
  secret: string;
  otpauthUri: string;
}

const GENERIC_FAILURE = 'The request failed. Check the details and try again.';

async function postJson(url: string, method: string, body: unknown): Promise<Response> {
  return fetch(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/** Everything that changes how the administrator signs in (§34, §113, §114). */
export function SecurityPanel({
  mfaEnabled,
  sessions,
}: {
  mfaEnabled: boolean;
  sessions: SessionSummary[];
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const [enrolment, setEnrolment] = useState<EnrolmentState | null>(null);

  const startEnrolment = async (): Promise<void> => {
    setPending(true);
    setMessage(null);
    try {
      const response = await postJson('/api/v1/admin/auth/mfa/enrolment', 'POST', {});
      if (!response.ok) {
        const failure = (await response.json().catch(() => ({}))) as { error?: string };
        setMessage({
          tone: 'bad',
          text:
            failure.error === 'security_not_configured'
              ? 'Server-side encryption key is not configured, so enrolment cannot start.'
              : failure.error === 'already_enrolled'
                ? 'A second factor is already enrolled.'
                : GENERIC_FAILURE,
        });
        return;
      }
      const payload = (await response.json()) as EnrolmentState;
      setEnrolment(payload);
    } catch {
      setMessage({ tone: 'bad', text: 'The server could not be reached.' });
    } finally {
      setPending(false);
    }
  };

  const confirmEnrolment = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setMessage(null);
    try {
      const response = await postJson('/api/v1/admin/auth/mfa/enrolment', 'PUT', {
        code: String(form.get('code') ?? '').replace(/\s/g, ''),
      });
      if (!response.ok) {
        setMessage({ tone: 'bad', text: 'That code was not accepted. Use the current code.' });
        return;
      }
      setEnrolment(null);
      setMessage({ tone: 'ok', text: 'Second factor enrolled.' });
      router.refresh();
    } finally {
      setPending(false);
    }
  };

  const disableMfa = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setMessage(null);
    try {
      const response = await fetch('/api/v1/admin/auth/mfa/enrolment', {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ password: String(form.get('password') ?? '') }),
      });
      if (!response.ok) {
        setMessage({ tone: 'bad', text: 'The password was not accepted.' });
        return;
      }
      setMessage({ tone: 'ok', text: 'Second factor removed.' });
      router.refresh();
    } finally {
      setPending(false);
    }
  };

  const changePassword = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setPending(true);
    setMessage(null);
    try {
      const response = await postJson('/api/v1/admin/auth/password', 'POST', {
        currentPassword: String(data.get('currentPassword') ?? ''),
        newPassword: String(data.get('newPassword') ?? ''),
      });
      if (!response.ok) {
        const failure = (await response.json().catch(() => ({}))) as {
          error?: string;
          problems?: string[];
        };
        setMessage({
          tone: 'bad',
          text: failure.problems?.join(' ') ?? 'The password could not be changed.',
        });
        return;
      }
      form.reset();
      setMessage({ tone: 'ok', text: 'Password changed. Other sessions were revoked.' });
      router.refresh();
    } finally {
      setPending(false);
    }
  };

  const revokeOthers = async (): Promise<void> => {
    setPending(true);
    setMessage(null);
    try {
      const response = await fetch('/api/v1/admin/sessions', { method: 'DELETE' });
      if (!response.ok) {
        setMessage({ tone: 'bad', text: GENERIC_FAILURE });
        return;
      }
      const payload = (await response.json()) as { revoked: number };
      setMessage({
        tone: 'ok',
        text: `${payload.revoked} other ${payload.revoked === 1 ? 'session' : 'sessions'} revoked.`,
      });
      router.refresh();
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="admin-stack">
      {message ? (
        <p className={`notice ${message.tone === 'ok' ? 'notice--ok' : 'notice--bad'}`}>
          {message.text}
        </p>
      ) : null}

      <section>
        <h2>Second factor</h2>
        <p className="muted">
          {mfaEnabled
            ? 'An authenticator app is required after the password.'
            : 'Not enrolled. Enrolling adds a time-based code to the password step.'}
        </p>

        {mfaEnabled ? (
          <form className="form" onSubmit={disableMfa}>
            <label className="field">
              <span>Confirm with your password to remove the second factor</span>
              <input
                name="password"
                type="password"
                required
                maxLength={200}
                autoComplete="current-password"
              />
            </label>
            <button className="button button--quiet" type="submit" disabled={pending}>
              Remove second factor
            </button>
          </form>
        ) : enrolment ? (
          <div className="notice notice--ok">
            <p>Add this secret to your authenticator app, then confirm with a generated code.</p>
            <p>
              <code className="secret">{enrolment.secret}</code>
            </p>
            <p className="small muted">
              Or open: <code>{enrolment.otpauthUri}</code>
            </p>
            <form className="form" onSubmit={confirmEnrolment}>
              <label className="field">
                <span>Code from the app</span>
                <input
                  name="code"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  autoFocus
                />
              </label>
              <button className="button" type="submit" disabled={pending}>
                Confirm enrolment
              </button>
            </form>
          </div>
        ) : (
          <button className="button" type="button" onClick={startEnrolment} disabled={pending}>
            Start enrolment
          </button>
        )}
      </section>

      <section>
        <h2>Password</h2>
        <form className="form" onSubmit={changePassword}>
          <label className="field">
            <span>Current password</span>
            <input
              name="currentPassword"
              type="password"
              required
              maxLength={200}
              autoComplete="current-password"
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
            Change password
          </button>
        </form>
      </section>

      <section>
        <h2>Active sessions</h2>
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Started</th>
              <th scope="col">Last seen</th>
              <th scope="col">Expires</th>
              <th scope="col">Device</th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((session) => (
              <tr key={session.id}>
                <td>{new Date(session.createdAt).toISOString()}</td>
                <td>{new Date(session.lastSeenAt).toISOString()}</td>
                <td>{new Date(session.expiresAt).toISOString()}</td>
                <td className="small">
                  {session.current ? 'This device · ' : ''}
                  {session.userAgent ?? 'Unknown client'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          <button
            className="button button--quiet"
            type="button"
            onClick={revokeOthers}
            disabled={pending}
          >
            Revoke every other session
          </button>
        </p>
      </section>
    </div>
  );
}
