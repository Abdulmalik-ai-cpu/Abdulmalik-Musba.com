'use client';

import { contactStatusValues, type ContactStatus } from '@portfolio/domain';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { describeFailure, sendJson } from '@/lib/admin/client';

const LABELS: Record<ContactStatus, string> = {
  NEW: 'New',
  READ: 'Read',
  IN_PROGRESS: 'In progress',
  RESPONDED: 'Responded',
  ARCHIVED: 'Archived',
  SPAM: 'Spam',
};

export function ContactStatusForm({
  id,
  status,
}: {
  id: string;
  status: ContactStatus;
}) {
  const router = useRouter();
  const [value, setValue] = useState<ContactStatus>(status);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setMessage(null);

    const result = await sendJson(`/api/v1/admin/contact/${id}`, 'PATCH', { status: value });
    setPending(false);
    if (!result.ok) {
      setMessage({ ok: false, text: describeFailure(result) });
      return;
    }
    setMessage({ ok: true, text: 'Message status updated.' });
    router.refresh();
  }

  return (
    <form className="form" onSubmit={submit}>
      <label className="field">
        Status
        <select value={value} onChange={(event) => setValue(event.target.value as ContactStatus)}>
          {contactStatusValues.map((option) => (
            <option key={option} value={option}>
              {LABELS[option]}
            </option>
          ))}
        </select>
      </label>
      {message ? (
        <p
          className={`notice ${message.ok ? 'notice--ok' : 'notice--bad'}`}
          role={message.ok ? 'status' : 'alert'}
        >
          {message.text}
        </p>
      ) : null}
      <div className="form-actions">
        <button className="button" type="submit" disabled={pending || value === status}>
          {pending ? 'Saving…' : 'Update status'}
        </button>
      </div>
    </form>
  );
}
