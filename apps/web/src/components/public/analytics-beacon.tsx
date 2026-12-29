'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

/**
 * Sends one page-view event per navigation when the first-party analytics adapter is enabled
 * (§42). No cookie is read or written; the server hashes the request facts for the day.
 */
export function AnalyticsBeacon({ enabled }: { enabled: boolean }) {
  const pathname = usePathname();

  useEffect(() => {
    if (!enabled || !pathname) return;
    if (pathname.startsWith('/admin') || pathname.startsWith('/api')) return;

    const body = JSON.stringify({ path: pathname, referrer: document.referrer });
    if (navigator.sendBeacon) {
      const sent = navigator.sendBeacon(
        '/api/v1/analytics/event',
        new Blob([body], { type: 'application/json' }),
      );
      if (sent) return;
    }

    void fetch('/api/v1/analytics/event', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
      credentials: 'same-origin',
      keepalive: true,
    }).catch(() => undefined);
  }, [enabled, pathname]);

  return null;
}
