'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { describeFailure, sendJson } from '@/lib/admin/client';

interface BiographyVersion {
  id: string;
  kind: 'SHORT' | 'LONG';
  contentMd: string;
  version: number;
  isCurrent: boolean;
  changeSummary: string | null;
  createdAt: string;
}

/**
 * Biography edits append a version instead of overwriting (§14, §88). The previous text stays
 * readable below the editor, so nothing the owner wrote is lost.
 */
export function BiographyEditor({ versions }: { versions: BiographyVersion[] }) {
  const router = useRouter();
  const [kind, setKind] = useState<'SHORT' | 'LONG'>('SHORT');
  const current = versions.find((version) => version.kind === kind && version.isCurrent);
  const [content, setContent] = useState(current?.contentMd ?? '');
  const [summary, setSummary] = useState('');
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  function switchKind(next: 'SHORT' | 'LONG') {
    setKind(next);
    const latest = versions.find((version) => version.kind === next && version.isCurrent);
    setContent(latest?.contentMd ?? '');
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (content.trim().length < 50) {
      setMessage({ ok: false, text: 'A biography needs at least 50 characters.' });
      return;
    }
    setPending(true);
    setMessage(null);

    const result = await sendJson('/api/v1/admin/profile/biography', 'POST', {
      kind,
      contentMd: content,
      changeSummary: summary.trim() || null,
    });

    setPending(false);
    if (!result.ok) {
      setMessage({ ok: false, text: describeFailure(result) });
      return;
    }
    setMessage({ ok: true, text: 'A new version was saved; the previous one is kept below.' });
    setSummary('');
    router.refresh();
  }

  const history = versions.filter((version) => version.kind === kind);

  return (
    <div>
      <form className="form" onSubmit={submit} noValidate>
        <label className="field">
          Length
          <select
            value={kind}
            onChange={(event) => switchKind(event.target.value as 'SHORT' | 'LONG')}
          >
            <option value="SHORT">Short</option>
            <option value="LONG">Long</option>
          </select>
        </label>
        <label className="field">
          Biography
          <textarea
            value={content}
            maxLength={50_000}
            onChange={(event) => setContent(event.target.value)}
            style={{ minHeight: '12rem' }}
          />
          <small>{content.trim().length} characters (minimum 50).</small>
        </label>
        <label className="field">
          Change summary
          <input
            value={summary}
            maxLength={500}
            onChange={(event) => setSummary(event.target.value)}
          />
        </label>

        {message && (
          <p
            className={`notice ${message.ok ? 'notice--ok' : 'notice--bad'}`}
            role={message.ok ? 'status' : 'alert'}
          >
            {message.text}
          </p>
        )}

        <div className="form-actions">
          <button className="button" type="submit" disabled={pending}>
            {pending ? 'Saving…' : 'Save as a new version'}
          </button>
        </div>
      </form>

      <h3>Previous versions</h3>
      {history.length === 0 ? (
        <p className="muted">No version stored yet.</p>
      ) : (
        <ul className="revision-list">
          {history.map((version) => (
            <li key={version.id}>
              <details>
                <summary>
                  v{version.version} · {new Date(version.createdAt).toLocaleString('en-GB')} ·{' '}
                  {version.isCurrent ? 'current' : 'superseded'}
                  {version.changeSummary ? ` · ${version.changeSummary}` : ''}
                </summary>
                <p>{version.contentMd}</p>
              </details>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
