'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { describeFailure, sendJson } from '@/lib/admin/client';

interface Revision {
  id: string;
  version: number;
  action: string;
  summary: string | null;
  publishState: string | null;
  editorEmail: string | null;
  createdAt: string;
}

interface SnapshotResponse {
  version: number;
  snapshot: Record<string, unknown>;
}

/**
 * Inspect and roll back previous versions (§14). Restoring content never changes its state.
 * Column labels are handed in by the server page so the browser bundle never loads the
 * database package.
 */
export function RevisionsPanel({
  entity,
  id,
  columnLabels,
}: {
  entity: string;
  id: string;
  columnLabels: Record<string, string>;
}) {
  const router = useRouter();
  const [revisions, setRevisions] = useState<Revision[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openVersion, setOpenVersion] = useState<number | null>(null);
  const [snapshot, setSnapshot] = useState<Record<string, unknown> | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const response = await fetch(`/api/v1/admin/content/${entity}/${id}/revisions`, {
      credentials: 'same-origin',
    });
    if (!response.ok) {
      setError('The revision list could not be loaded.');
      return;
    }
    const payload = (await response.json()) as { data: Revision[] };
    setRevisions(payload.data);
  }, [entity, id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function view(version: number) {
    if (openVersion === version) {
      setOpenVersion(null);
      setSnapshot(null);
      return;
    }
    const response = await fetch(`/api/v1/admin/content/${entity}/${id}/revisions/${version}`, {
      credentials: 'same-origin',
    });
    if (!response.ok) {
      setError('That version could not be loaded.');
      return;
    }
    const payload = (await response.json()) as { data: SnapshotResponse };
    setOpenVersion(version);
    setSnapshot(payload.data.snapshot);
  }

  async function restore(version: number) {
    if (
      pending ||
      !window.confirm(`Restore version ${version}? The current content is kept as a revision.`)
    ) {
      return;
    }
    setPending(true);
    setMessage(null);

    const result = await sendJson(`/api/v1/admin/content/${entity}/${id}/action`, 'POST', {
      type: 'revision-restore',
      version,
    });

    setPending(false);
    if (!result.ok) {
      setMessage({ ok: false, text: describeFailure(result) });
      return;
    }
    setMessage({ ok: true, text: `Version ${version} restored.` });
    await load();
    router.refresh();
  }

  return (
    <div className="panel">
      <h2>Revision history</h2>
      {message && (
        <p
          className={`notice ${message.ok ? 'notice--ok' : 'notice--bad'}`}
          role={message.ok ? 'status' : 'alert'}
        >
          {message.text}
        </p>
      )}
      {error && (
        <p className="notice notice--bad" role="alert">
          {error}
        </p>
      )}
      {revisions === null && <p className="muted">Loading…</p>}
      {revisions && revisions.length === 0 && <p className="muted">No revision recorded yet.</p>}

      {revisions && revisions.length > 0 && (
        <ul className="revision-list">
          {revisions.map((revision) => (
            <li key={revision.id}>
              <div>
                <strong>v{revision.version}</strong> · {revision.action}
                {revision.summary ? ` · ${revision.summary}` : ''}
                <div className="small muted">
                  {revision.editorEmail ?? 'system'} ·{' '}
                  {new Date(revision.createdAt).toLocaleString('en-GB')}
                </div>
              </div>
              <div className="row-actions">
                <button
                  className="link-button"
                  type="button"
                  onClick={() => void view(revision.version)}
                >
                  {openVersion === revision.version ? 'Hide' : 'Inspect'}
                </button>
                <button
                  className="link-button"
                  type="button"
                  disabled={pending}
                  onClick={() => void restore(revision.version)}
                >
                  Restore
                </button>
              </div>
              {openVersion === revision.version && snapshot && (
                <table className="data-table">
                  <tbody>
                    {Object.entries(snapshot)
                      .filter(([key]) => key !== 'id')
                      .map(([key, value]) => (
                        <tr key={key}>
                          <th scope="row">{columnLabels[key] ?? key}</th>
                          <td>
                            {value === null || value === ''
                              ? '—'
                              : typeof value === 'object'
                                ? JSON.stringify(value)
                                : String(value)}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
