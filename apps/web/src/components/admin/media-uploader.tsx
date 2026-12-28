'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

interface UploadResult {
  id: string;
  fileName: string;
}

/** Upload through the validated intake, then show what actually landed (§15, §37, §77). */
export function MediaUploader() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function upload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get('file');
    if (!(file instanceof File) || file.size === 0) {
      setMessage({ ok: false, text: 'Choose a file first.' });
      return;
    }

    setPending(true);
    setMessage(null);

    const response = await fetch('/api/v1/admin/media/uploads', {
      method: 'POST',
      body: data,
      credentials: 'same-origin',
    });

    const payload = (await response.json().catch(() => null)) as {
      data?: UploadResult;
      error?: string;
      message?: string;
      reason?: string;
      code?: string;
    } | null;

    setPending(false);

    if (!response.ok) {
      setMessage({ ok: false, text: failureText(payload) });
      return;
    }

    setMessage({ ok: true, text: `Uploaded ${payload?.data?.fileName ?? 'the file'}.` });
    form.reset();
    inputRef.current?.focus();
    router.refresh();
  }

  return (
    <form className="form" onSubmit={upload} encType="multipart/form-data">
      <label className="field">
        File
        <input
          ref={inputRef}
          type="file"
          name="file"
          accept="image/jpeg,image/png,image/webp,image/avif,application/pdf"
          required
        />
        <small>
          Images up to 10 MB, PDFs up to 25 MB. The type is verified from the bytes, not the name.
        </small>
      </label>
      <label className="field">
        Kind
        <select name="kind" defaultValue="IMAGE">
          <option value="IMAGE">Image</option>
          <option value="DOCUMENT">Document</option>
        </select>
      </label>
      <label className="field">
        Title
        <input name="title" maxLength={200} />
      </label>
      <label className="field">
        Visibility
        <select name="visibility" defaultValue="PRIVATE">
          <option value="PRIVATE">Private (admin only)</option>
          <option value="ADMIN_ONLY">Admin only</option>
          <option value="UNLISTED">Unlisted</option>
          <option value="PUBLIC">Public</option>
        </select>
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
          {pending ? 'Uploading…' : 'Upload'}
        </button>
      </div>
    </form>
  );
}

function failureText(
  payload: { error?: string; message?: string; reason?: string; code?: string } | null,
): string {
  if (payload?.reason) return `${payload.reason} (${payload.code ?? payload.error ?? 'rejected'})`;
  return payload?.message ?? payload?.error ?? 'The upload was refused.';
}
