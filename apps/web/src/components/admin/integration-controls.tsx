'use client';

import type { IntegrationKind } from '@portfolio/domain';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { describeFailure, sendJson } from '@/lib/admin/client';

export function IntegrationToggle({
  kind,
  isEnabled,
}: {
  kind: IntegrationKind;
  isEnabled: boolean;
}) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(isEnabled);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function save(next: boolean) {
    if (pending) return;
    setPending(true);
    setMessage(null);
    setEnabled(next);
    const result = await sendJson(`/api/v1/admin/integrations/${kind}`, 'PATCH', {
      isEnabled: next,
    });
    setPending(false);
    if (!result.ok) {
      setEnabled(!next);
      setMessage(describeFailure(result));
      return;
    }
    setMessage(next ? 'Integration switched on.' : 'Integration switched off.');
    router.refresh();
  }

  return (
    <div className="form-actions">
      <label className="field field--check">
        <input
          type="checkbox"
          checked={enabled}
          disabled={pending}
          onChange={(event) => void save(event.target.checked)}
        />
        Enabled
      </label>
      {message ? (
        <p className="small" role="status">
          {message}
        </p>
      ) : null}
    </div>
  );
}

export function RetryWebhooksButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function retry() {
    if (pending) return;
    setPending(true);
    setMessage(null);
    const result = await sendJson<{ delivered: number; failed: number }>(
      '/api/v1/admin/integrations/webhook/retry',
      'POST',
    );
    setPending(false);
    if (!result.ok) {
      setMessage(describeFailure(result));
      return;
    }
    setMessage(`Delivered ${result.data.delivered}; failed ${result.data.failed}.`);
    router.refresh();
  }

  return (
    <div className="form-actions">
      <button className="button button--quiet" type="button" onClick={retry} disabled={pending}>
        {pending ? 'Retrying…' : 'Retry pending webhooks'}
      </button>
      {message ? (
        <p className="small" role="status">
          {message}
        </p>
      ) : null}
    </div>
  );
}
