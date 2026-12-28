'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { describeFailure, sendJson } from '@/lib/admin/client';

export interface MediaAssetView {
  id: string;
  title: string | null;
  fileName: string;
  mimeType: string;
  byteSize: number;
  mediaKind: string;
  altText: string | null;
  caption: string | null;
  description: string | null;
  visibility: string;
  createdAt: string;
}

/** Metadata editing and removal for one asset, with the file served through the gated route. */
export function MediaCard({ asset }: { asset: MediaAssetView }) {
  const router = useRouter();
  const [title, setTitle] = useState(asset.title ?? '');
  const [altText, setAltText] = useState(asset.altText ?? '');
  const [caption, setCaption] = useState(asset.caption ?? '');
  const [visibility, setVisibility] = useState(asset.visibility);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const url = `/api/v1/media/${asset.id}`;

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setMessage(null);

    const result = await sendJson(`/api/v1/admin/media/${asset.id}`, 'PATCH', {
      title: title.trim() || null,
      altText: altText.trim() || null,
      caption: caption.trim() || null,
      visibility,
    });

    setPending(false);
    if (!result.ok) {
      setMessage({ ok: false, text: describeFailure(result) });
      return;
    }
    setMessage({ ok: true, text: 'Saved.' });
    router.refresh();
  }

  async function remove() {
    if (
      pending ||
      !window.confirm(
        'Remove this asset from the library? The file is kept until the library is purged.',
      )
    ) {
      return;
    }
    setPending(true);
    const result = await sendJson(`/api/v1/admin/media/${asset.id}`, 'DELETE');
    setPending(false);
    if (!result.ok) {
      setMessage({ ok: false, text: describeFailure(result) });
      return;
    }
    router.refresh();
  }

  const isImage = asset.mimeType.startsWith('image/');

  return (
    <div className="media-card">
      {isImage ? (
        // Media is served by our own authenticated route, so Next's optimiser is not in the path.
        <img src={url} alt={asset.altText ?? ''} loading="lazy" />
      ) : (
        <div className="media-placeholder" aria-hidden="true">
          {asset.mediaKind}
        </div>
      )}
      <strong>{asset.title ?? asset.fileName}</strong>
      <span className="small muted">
        {asset.mimeType} · {(asset.byteSize / 1024).toFixed(0)} KB
      </span>
      <span className={`badge badge--${asset.visibility === 'PUBLIC' ? 'published' : 'draft'}`}>
        {asset.visibility}
      </span>
      <a href={url} target="_blank" rel="noreferrer">
        Open file
      </a>

      <form className="form" onSubmit={save}>
        <label className="field">
          Title
          <input value={title} maxLength={200} onChange={(event) => setTitle(event.target.value)} />
        </label>
        <label className="field">
          Alt text
          <input
            value={altText}
            maxLength={500}
            onChange={(event) => setAltText(event.target.value)}
          />
        </label>
        <label className="field">
          Caption
          <input
            value={caption}
            maxLength={1000}
            onChange={(event) => setCaption(event.target.value)}
          />
        </label>
        <label className="field">
          Visibility
          <select value={visibility} onChange={(event) => setVisibility(event.target.value)}>
            <option value="PRIVATE">Private</option>
            <option value="ADMIN_ONLY">Admin only</option>
            <option value="UNLISTED">Unlisted</option>
            <option value="PUBLIC">Public</option>
          </select>
        </label>
        {message && (
          <p className={`notice ${message.ok ? 'notice--ok' : 'notice--bad'}`} role="status">
            {message.text}
          </p>
        )}
        <div className="row-actions">
          <button className="button button--quiet" type="submit" disabled={pending}>
            {pending ? 'Saving…' : 'Save'}
          </button>
          <button
            className="link-button"
            type="button"
            onClick={() => void remove()}
            disabled={pending}
          >
            Remove
          </button>
        </div>
      </form>
    </div>
  );
}
