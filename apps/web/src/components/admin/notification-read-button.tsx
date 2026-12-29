'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { sendJson } from '@/lib/admin/client';

export function NotificationReadButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function markRead() {
    if (pending) return;
    setPending(true);
    await sendJson(`/api/v1/admin/notifications/${id}`, 'PATCH');
    setPending(false);
    router.refresh();
  }

  return (
    <button className="link-button" type="button" onClick={markRead} disabled={pending}>
      {pending ? 'Marking…' : 'Mark read'}
    </button>
  );
}
