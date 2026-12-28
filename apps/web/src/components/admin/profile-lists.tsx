'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { describeFailure, sendJson } from '@/lib/admin/client';

interface Language {
  id: string;
  languageCode: string;
  label: string | null;
  proficiency: string;
}

interface ExternalProfile {
  id: string;
  kind: string;
  url: string;
  label: string | null;
  visibility: string;
  isPrimary: boolean;
}

export function LanguageList({ languages }: { languages: Language[] }) {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [label, setLabel] = useState('');
  const [proficiency, setProficiency] = useState('PROFESSIONAL');
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function add(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setMessage(null);
    const result = await sendJson('/api/v1/admin/profile/languages', 'POST', {
      languageCode: code.trim(),
      label: label.trim() || null,
      proficiency,
    });
    setPending(false);
    if (!result.ok) {
      setMessage({ ok: false, text: describeFailure(result) });
      return;
    }
    setCode('');
    setLabel('');
    router.refresh();
  }

  async function remove(id: string) {
    if (!window.confirm('Remove this language?')) return;
    const result = await sendJson(`/api/v1/admin/profile/languages/${id}`, 'DELETE');
    if (!result.ok) {
      setMessage({ ok: false, text: describeFailure(result) });
      return;
    }
    router.refresh();
  }

  return (
    <div>
      {languages.length === 0 ? (
        <p className="muted">No language recorded.</p>
      ) : (
        <ul className="revision-list">
          {languages.map((language) => (
            <li key={language.id}>
              <span>
                {language.label ?? language.languageCode} · {language.proficiency.toLowerCase()}
              </span>
              <button
                className="link-button"
                type="button"
                onClick={() => void remove(language.id)}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      <form className="toolbar" onSubmit={add}>
        <label className="field">
          Language code
          <input
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder="en-GB"
            maxLength={20}
          />
        </label>
        <label className="field">
          Label
          <input value={label} onChange={(event) => setLabel(event.target.value)} maxLength={120} />
        </label>
        <label className="field">
          Proficiency
          <select value={proficiency} onChange={(event) => setProficiency(event.target.value)}>
            {['NATIVE', 'FLUENT', 'PROFESSIONAL', 'INTERMEDIATE', 'BASIC'].map((value) => (
              <option key={value} value={value}>
                {value.toLowerCase()}
              </option>
            ))}
          </select>
        </label>
        <button className="button button--quiet" type="submit" disabled={pending || !code.trim()}>
          {pending ? 'Adding…' : 'Add language'}
        </button>
      </form>

      {message && (
        <p className="notice notice--bad" role="alert">
          {message.text}
        </p>
      )}
    </div>
  );
}

export function ExternalProfileList({ profiles }: { profiles: ExternalProfile[] }) {
  const router = useRouter();
  const [kind, setKind] = useState('GITHUB');
  const [url, setUrl] = useState('');
  const [label, setLabel] = useState('');
  const [visibility, setVisibility] = useState('PUBLIC');
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function add(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setMessage(null);
    const result = await sendJson('/api/v1/admin/profile/links', 'POST', {
      kind,
      url: url.trim(),
      label: label.trim() || null,
      visibility,
      isPrimary: false,
    });
    setPending(false);
    if (!result.ok) {
      setMessage({ ok: false, text: describeFailure(result) });
      return;
    }
    setUrl('');
    setLabel('');
    router.refresh();
  }

  async function remove(id: string) {
    if (!window.confirm('Remove this profile link?')) return;
    const result = await sendJson(`/api/v1/admin/profile/links/${id}`, 'DELETE');
    if (!result.ok) {
      setMessage({ ok: false, text: describeFailure(result) });
      return;
    }
    router.refresh();
  }

  return (
    <div>
      {profiles.length === 0 ? (
        <p className="muted">No social or professional profile recorded.</p>
      ) : (
        <ul className="revision-list">
          {profiles.map((profile) => (
            <li key={profile.id}>
              <span>
                {profile.kind} · {profile.label ?? profile.url} · {profile.visibility.toLowerCase()}
              </span>
              <button className="link-button" type="button" onClick={() => void remove(profile.id)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      <form className="toolbar" onSubmit={add}>
        <label className="field">
          Kind
          <select value={kind} onChange={(event) => setKind(event.target.value)}>
            {[
              'ORCID',
              'GOOGLE_SCHOLAR',
              'GITHUB',
              'LINKEDIN',
              'WEBSITE',
              'PERSONAL_DOMAIN',
              'REPOSITORY',
              'OTHER',
            ].map((value) => (
              <option key={value} value={value}>
                {value.replace('_', ' ').toLowerCase()}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          URL
          <input value={url} onChange={(event) => setUrl(event.target.value)} maxLength={2000} />
        </label>
        <label className="field">
          Label
          <input value={label} onChange={(event) => setLabel(event.target.value)} maxLength={200} />
        </label>
        <label className="field">
          Visibility
          <select value={visibility} onChange={(event) => setVisibility(event.target.value)}>
            <option value="PUBLIC">Public</option>
            <option value="UNLISTED">Unlisted</option>
            <option value="PRIVATE">Private</option>
          </select>
        </label>
        <button className="button button--quiet" type="submit" disabled={pending || !url.trim()}>
          {pending ? 'Adding…' : 'Add link'}
        </button>
      </form>

      {message && (
        <p className="notice notice--bad" role="alert">
          {message.text}
        </p>
      )}
    </div>
  );
}
