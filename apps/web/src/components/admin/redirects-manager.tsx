'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { describeFailure, sendJson } from '@/lib/admin/client';

export interface RedirectView {
  id: string;
  fromPath: string;
  toPath: string;
  statusCode: number;
  note: string | null;
  isActive: boolean;
  createdAt: string;
}

/** The permanent link register: old addresses stay visible and can be switched off, not erased. */
export function RedirectsManager({ redirects }: { redirects: RedirectView[] }) {
  const router = useRouter();
  const [draft, setDraft] = useState({ fromPath: '', toPath: '', note: '' });
  const [targets, setTargets] = useState<Record<string, string>>(
    Object.fromEntries(redirects.map((row) => [row.id, row.toPath])),
  );
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setMessage(null);

    const result = await sendJson('/api/v1/admin/redirects', 'POST', {
      fromPath: draft.fromPath.trim(),
      toPath: draft.toPath.trim(),
      note: draft.note.trim() || undefined,
    });

    setPending(false);
    if (!result.ok) {
      setMessage({ ok: false, text: describeFailure(result) });
      return;
    }
    setDraft({ fromPath: '', toPath: '', note: '' });
    setMessage({ ok: true, text: 'Redirect created.' });
    router.refresh();
  }

  async function saveTarget(id: string) {
    if (pending) return;
    setPending(true);
    setMessage(null);

    const result = await sendJson(`/api/v1/admin/redirects/${id}`, 'PATCH', {
      toPath: targets[id],
    });

    setPending(false);
    setMessage(
      result.ok
        ? { ok: true, text: 'Destination updated.' }
        : { ok: false, text: describeFailure(result) },
    );
    if (result.ok) router.refresh();
  }

  async function setActive(id: string, isActive: boolean) {
    if (pending) return;
    setPending(true);
    setMessage(null);

    const result = await sendJson(`/api/v1/admin/redirects/${id}`, 'PATCH', { isActive });

    setPending(false);
    setMessage(
      result.ok
        ? { ok: true, text: isActive ? 'Redirect activated.' : 'Redirect deactivated.' }
        : { ok: false, text: describeFailure(result) },
    );
    if (result.ok) router.refresh();
  }

  return (
    <>
      {message ? (
        <p className={message.ok ? 'notice' : 'notice notice--bad'} role="status">
          {message.text}
        </p>
      ) : null}

      <form className="form" onSubmit={create} noValidate>
        <h2>Add a permanent link</h2>
        <p className="small muted">
          The old path answers 301 to the new destination. Use a path beginning with “/”, or a full
          external address.
        </p>
        <label className="field">
          Old path
          <input
            value={draft.fromPath}
            maxLength={2000}
            placeholder="/projects/old-name"
            onChange={(event) => setDraft({ ...draft, fromPath: event.target.value })}
            required
          />
        </label>
        <label className="field">
          New destination
          <input
            value={draft.toPath}
            maxLength={2000}
            placeholder="/projects/new-name"
            onChange={(event) => setDraft({ ...draft, toPath: event.target.value })}
            required
          />
        </label>
        <label className="field">
          Note (why this moved)
          <textarea
            value={draft.note}
            maxLength={500}
            onChange={(event) => setDraft({ ...draft, note: event.target.value })}
          />
        </label>
        <button className="button" type="submit" disabled={pending}>
          {pending ? 'Saving…' : 'Create redirect'}
        </button>
      </form>

      <div className="panel">
        <h2>Redirect history</h2>
        {redirects.length === 0 ? (
          <p className="muted">No redirects yet. A changed slug adds one automatically.</p>
        ) : (
          <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Old path</th>
                <th scope="col">Destination</th>
                <th scope="col">State</th>
                <th scope="col">Created</th>
                <th scope="col">Action</th>
              </tr>
            </thead>
            <tbody>
              {redirects.map((row) => (
                <tr key={row.id}>
                  <td>
                    <code>{row.fromPath}</code>
                    {row.note ? <p className="small muted">{row.note}</p> : null}
                  </td>
                  <td>
                    <label className="field">
                      <span className="visually-hidden">Destination for {row.fromPath}</span>
                      <input
                        value={targets[row.id] ?? row.toPath}
                        maxLength={2000}
                        onChange={(event) =>
                          setTargets({ ...targets, [row.id]: event.target.value })
                        }
                      />
                    </label>
                  </td>
                  <td>{row.isActive ? `Active (${row.statusCode})` : 'Inactive'}</td>
                  <td>{new Date(row.createdAt).toISOString().slice(0, 10)}</td>
                  <td>
                    <button
                      className="button button--quiet"
                      type="button"
                      disabled={pending}
                      onClick={() => saveTarget(row.id)}
                    >
                      Save target
                    </button>
                    <button
                      className="button button--quiet"
                      type="button"
                      disabled={pending}
                      onClick={() => setActive(row.id, !row.isActive)}
                    >
                      {row.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </div>
    </>
  );
}
