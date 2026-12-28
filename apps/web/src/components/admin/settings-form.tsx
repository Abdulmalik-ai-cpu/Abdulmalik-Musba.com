'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { describeFailure, sendJson } from '@/lib/admin/client';

interface SettingsView {
  siteName: string | null;
  tagline: string | null;
  description: string | null;
  contactEmail: string | null;
  copyrightText: string | null;
  footerNote: string | null;
  robotsPolicy: 'INDEX' | 'NOINDEX';
  maintenanceMode: boolean;
  maintenanceMessage: string | null;
  themeAccent: string | null;
}

/** Site identity, robots, maintenance mode and the single accent colour (§22, §108). */
export function SettingsForm({ settings }: { settings: SettingsView }) {
  const router = useRouter();
  const [values, setValues] = useState({
    siteName: settings.siteName ?? '',
    tagline: settings.tagline ?? '',
    description: settings.description ?? '',
    contactEmail: settings.contactEmail ?? '',
    copyrightText: settings.copyrightText ?? '',
    footerNote: settings.footerNote ?? '',
    robotsPolicy: settings.robotsPolicy,
    maintenanceMode: settings.maintenanceMode,
    maintenanceMessage: settings.maintenanceMessage ?? '',
    themeAccent: settings.themeAccent ?? '',
  });
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  function set<K extends keyof typeof values>(key: K, value: (typeof values)[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setMessage(null);

    const result = await sendJson('/api/v1/admin/settings', 'PUT', {
      ...values,
      siteName: values.siteName.trim() || null,
      tagline: values.tagline.trim() || null,
      description: values.description.trim() || null,
      contactEmail: values.contactEmail.trim() || null,
      copyrightText: values.copyrightText.trim() || null,
      footerNote: values.footerNote.trim() || null,
      maintenanceMessage: values.maintenanceMessage.trim() || null,
      themeAccent: values.themeAccent.trim() || null,
    });

    setPending(false);
    if (!result.ok) {
      setMessage({ ok: false, text: describeFailure(result) });
      return;
    }
    setMessage({ ok: true, text: 'Settings saved.' });
    router.refresh();
  }

  return (
    <form className="form" onSubmit={submit} noValidate>
      <label className="field">
        Site name
        <input
          value={values.siteName}
          maxLength={200}
          onChange={(event) => set('siteName', event.target.value)}
        />
      </label>
      <label className="field">
        Tagline
        <input
          value={values.tagline}
          maxLength={300}
          onChange={(event) => set('tagline', event.target.value)}
        />
      </label>
      <label className="field">
        Description
        <textarea
          value={values.description}
          maxLength={2000}
          onChange={(event) => set('description', event.target.value)}
        />
      </label>
      <label className="field">
        Contact email
        <input
          type="email"
          value={values.contactEmail}
          maxLength={320}
          onChange={(event) => set('contactEmail', event.target.value)}
        />
      </label>
      <label className="field">
        Copyright text
        <input
          value={values.copyrightText}
          maxLength={300}
          onChange={(event) => set('copyrightText', event.target.value)}
        />
        <small>Shown in the footer exactly as written.</small>
      </label>
      <label className="field">
        Footer note
        <input
          value={values.footerNote}
          maxLength={500}
          onChange={(event) => set('footerNote', event.target.value)}
        />
      </label>
      <label className="field">
        Search engines
        <select
          value={values.robotsPolicy}
          onChange={(event) => set('robotsPolicy', event.target.value as 'INDEX' | 'NOINDEX')}
        >
          <option value="INDEX">Index the public site</option>
          <option value="NOINDEX">Do not index</option>
        </select>
      </label>
      <label className="field">
        Theme accent
        <input
          value={values.themeAccent}
          maxLength={7}
          placeholder="#780AFA"
          onChange={(event) => set('themeAccent', event.target.value)}
        />
        <small>A six-digit hex colour from the confirmed palette (D6).</small>
      </label>

      <label className="field field--check">
        <input
          type="checkbox"
          checked={values.maintenanceMode}
          onChange={(event) => set('maintenanceMode', event.target.checked)}
        />
        Maintenance mode
      </label>
      <label className="field">
        Maintenance message
        <input
          value={values.maintenanceMessage}
          maxLength={1000}
          onChange={(event) => set('maintenanceMessage', event.target.value)}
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
          {pending ? 'Saving…' : 'Save settings'}
        </button>
      </div>
    </form>
  );
}
