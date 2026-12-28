'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { describeFailure, sendJson } from '@/lib/admin/client';

interface RecordActionsProps {
  entity: string;
  id: string;
  publishState: string;
  publishable: boolean;
}

type ActionType =
  | 'publish'
  | 'unpublish'
  | 'schedule'
  | 'archive'
  | 'unarchive'
  | 'review'
  | 'duplicate'
  | 'restore';

const LABELS: Record<ActionType, string> = {
  publish: 'Publish',
  unpublish: 'Unpublish',
  schedule: 'Schedule',
  archive: 'Archive',
  unarchive: 'Restore from archive',
  review: 'Send for review',
  duplicate: 'Duplicate',
  restore: 'Restore from trash',
};

/**
 * Lifecycle actions for one record (§12, §13). Destructive actions ask for a second, inline
 * confirmation; every action reports its own result or reason and cannot be fired twice.
 */
export function RecordActions({ entity, id, publishState, publishable }: RecordActionsProps) {
  const router = useRouter();
  const [pending, setPending] = useState<ActionType | null>(null);
  const [confirming, setConfirming] = useState<ActionType | null>(null);
  const [scheduledFor, setScheduledFor] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function run(type: ActionType) {
    if (pending) return;
    setPending(type);
    setMessage(null);

    const result = await sendJson<{ id: string }>(
      `/api/v1/admin/content/${entity}/${id}/action`,
      'POST',
      {
        type,
        scheduledFor: type === 'schedule' ? new Date(scheduledFor).toISOString() : undefined,
      },
    );

    setPending(null);
    setConfirming(null);

    if (!result.ok) {
      setMessage({ ok: false, text: describeFailure(result) });
      return;
    }

    setMessage({ ok: true, text: `${LABELS[type]} done.` });
    router.refresh();
  }

  const destructive: ActionType[] = ['publish', 'unpublish', 'archive', 'duplicate', 'restore'];
  const needsConfirmation = (type: ActionType) => destructive.includes(type);

  function button(type: ActionType, disabled = false) {
    if (confirming === type) {
      return (
        <span key={type} className="row-actions">
          <span className="small">Confirm {LABELS[type].toLowerCase()}?</span>
          <button
            className="link-button"
            type="button"
            onClick={() => void run(type)}
            disabled={pending !== null}
          >
            Yes
          </button>
          <button className="link-button" type="button" onClick={() => setConfirming(null)}>
            No
          </button>
        </span>
      );
    }

    return (
      <button
        key={type}
        className="button button--quiet"
        type="button"
        disabled={disabled || pending !== null}
        onClick={() => (needsConfirmation(type) ? setConfirming(type) : void run(type))}
      >
        {pending === type ? 'Working…' : LABELS[type]}
      </button>
    );
  }

  return (
    <div className="panel">
      <h2>Publishing</h2>
      <p className="small muted">
        Current state: <strong>{publishState}</strong>
      </p>

      {message && (
        <p
          className={`notice ${message.ok ? 'notice--ok' : 'notice--bad'}`}
          role={message.ok ? 'status' : 'alert'}
        >
          {message.text}
        </p>
      )}

      <div className="form-actions">
        <Link className="button button--quiet" href={`/admin/preview/${entity}/${id}`}>
          Preview
        </Link>

        {publishable && (
          <>
            {button('publish', publishState === 'PUBLISHED')}
            {publishState === 'ARCHIVED' && button('unarchive')}
            {publishState === 'DRAFT' && button('review')}
            {publishState !== 'PUBLISHED' && publishState !== 'ARCHIVED' && (
              <label className="field">
                Publish at
                <input
                  type="datetime-local"
                  value={scheduledFor}
                  onChange={(event) => setScheduledFor(event.target.value)}
                />
              </label>
            )}
            {publishState !== 'PUBLISHED' && publishState !== 'ARCHIVED' && (
              <button
                className="button button--quiet"
                type="button"
                disabled={pending !== null || scheduledFor === ''}
                onClick={() => void run('schedule')}
              >
                {pending === 'schedule' ? 'Working…' : LABELS.schedule}
              </button>
            )}
            {publishState === 'PUBLISHED' && button('unpublish')}
            {publishState !== 'ARCHIVED' && button('archive')}
          </>
        )}

        {button('duplicate')}
        {publishState !== 'PUBLISHED' && button('restore')}
      </div>

      <p className="small muted">
        Publication times are evaluated by the server; closing the browser does not stop them.
      </p>
    </div>
  );
}
