'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { describeFailure, sendJson } from '@/lib/admin/client';

interface PersonView {
  fullName: string;
  displayName: string | null;
  professionalTitle: string | null;
  shortIntro: string | null;
  locationText: string | null;
  nationalityText: string | null;
  pronouns: string | null;
  contactEmail: string | null;
}

/** The canonical identity (§8). Saving creates the row the first time and audits afterwards. */
export function PersonForm({ person }: { person: PersonView | null }) {
  const router = useRouter();
  const [values, setValues] = useState({
    fullName: person?.fullName ?? '',
    displayName: person?.displayName ?? '',
    professionalTitle: person?.professionalTitle ?? '',
    shortIntro: person?.shortIntro ?? '',
    locationText: person?.locationText ?? '',
    nationalityText: person?.nationalityText ?? '',
    pronouns: person?.pronouns ?? '',
    contactEmail: person?.contactEmail ?? '',
  });
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  function set(key: keyof typeof values, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (!values.fullName.trim()) {
      setMessage({ ok: false, text: 'The full name is required.' });
      return;
    }
    setPending(true);
    setMessage(null);

    const result = await sendJson('/api/v1/admin/profile', 'PUT', {
      ...Object.fromEntries(
        Object.entries(values).map(([key, value]) => [key, value.trim() || null]),
      ),
      fullName: values.fullName.trim(),
    });

    setPending(false);
    if (!result.ok) {
      setMessage({ ok: false, text: describeFailure(result) });
      return;
    }
    setMessage({ ok: true, text: 'Profile saved.' });
    router.refresh();
  }

  return (
    <form className="form" onSubmit={submit} noValidate>
      <label className="field">
        Full name
        <input
          value={values.fullName}
          maxLength={300}
          required
          aria-invalid={!values.fullName.trim()}
          onChange={(event) => set('fullName', event.target.value)}
        />
      </label>
      <label className="field">
        Display name
        <input
          value={values.displayName}
          maxLength={200}
          onChange={(event) => set('displayName', event.target.value)}
        />
      </label>
      <label className="field">
        Professional title
        <input
          value={values.professionalTitle}
          maxLength={200}
          onChange={(event) => set('professionalTitle', event.target.value)}
        />
      </label>
      <label className="field">
        Short introduction
        <textarea
          value={values.shortIntro}
          maxLength={500}
          onChange={(event) => set('shortIntro', event.target.value)}
        />
      </label>
      <label className="field">
        Location
        <input
          value={values.locationText}
          maxLength={200}
          onChange={(event) => set('locationText', event.target.value)}
        />
      </label>
      <label className="field">
        Nationality
        <input
          value={values.nationalityText}
          maxLength={120}
          onChange={(event) => set('nationalityText', event.target.value)}
        />
      </label>
      <label className="field">
        Pronouns
        <input
          value={values.pronouns}
          maxLength={60}
          onChange={(event) => set('pronouns', event.target.value)}
        />
      </label>
      <label className="field">
        Public contact email
        <input
          type="email"
          value={values.contactEmail}
          maxLength={320}
          onChange={(event) => set('contactEmail', event.target.value)}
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
          {pending ? 'Saving…' : 'Save profile'}
        </button>
      </div>
    </form>
  );
}
