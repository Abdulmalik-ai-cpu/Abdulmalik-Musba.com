'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

export interface PrivateData {
  legalName: string | null;
  dateOfBirth: string | null;
  phone: string | null;
  postalAddress: string | null;
  emergencyContact: string | null;
  notes: string | null;
}

const FIELDS: Array<{ name: keyof PrivateData; label: string; max: number; type?: string }> = [
  { name: 'legalName', label: 'Legal name', max: 200 },
  { name: 'dateOfBirth', label: 'Date of birth', max: 10, type: 'date' },
  { name: 'phone', label: 'Phone', max: 60, type: 'tel' },
  { name: 'postalAddress', label: 'Postal address', max: 500 },
  { name: 'emergencyContact', label: 'Emergency contact', max: 500 },
  { name: 'notes', label: 'Notes', max: 4000 },
];

/** Editing surface for the private record (§112). Never rendered on the public site. */
export function PrivateDataForm({ initial }: { initial: PrivateData }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const payload = Object.fromEntries(
      FIELDS.map((field) => [field.name, String(data.get(field.name) ?? '').trim() || null]),
    );

    setPending(true);
    setMessage(null);
    try {
      const response = await fetch('/api/v1/admin/private-data', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const failure = (await response.json().catch(() => ({}))) as { problems?: string[] };
        setMessage({ tone: 'bad', text: failure.problems?.join(' ') ?? 'Saving failed.' });
        return;
      }
      setMessage({ tone: 'ok', text: 'Private record saved and recorded in the audit log.' });
      router.refresh();
    } finally {
      setPending(false);
    }
  };

  return (
    <>
      {message ? (
        <p className={`notice ${message.tone === 'ok' ? 'notice--ok' : 'notice--bad'}`}>
          {message.text}
        </p>
      ) : null}

      <form className="form" onSubmit={submit}>
        {FIELDS.map((field) => (
          <label className="field" key={field.name}>
            <span>{field.label}</span>
            <input
              name={field.name}
              type={field.type ?? 'text'}
              defaultValue={initial[field.name] ?? ''}
              maxLength={field.max}
            />
          </label>
        ))}
        <button className="button" type="submit" disabled={pending}>
          {pending ? 'Saving…' : 'Save private record'}
        </button>
      </form>
    </>
  );
}
