'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { describeFailure, sendJson } from '@/lib/admin/client';

export interface NavigationRow {
  id: string;
  label: string;
  destination: string;
  isVisible: boolean;
  isExternal: boolean;
}

/**
 * Reordering writes the whole order, not just the moved pair, so two saves cannot interleave into
 * an ambiguous order (§12, §109).
 */
export function NavigationOrder({ items }: { items: NavigationRow[] }) {
  const router = useRouter();
  const [rows, setRows] = useState(items);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function move(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= rows.length || pending) return;

    const next = [...rows];
    const [moved] = next.splice(index, 1);
    if (!moved) return;
    next.splice(target, 0, moved);
    setRows(next);

    setPending(true);
    setMessage(null);
    const result = await sendJson('/api/v1/admin/content/reorder', 'POST', {
      entity: 'navigation_item',
      ids: next.map((row) => row.id),
    });
    setPending(false);

    if (!result.ok) {
      setRows(rows);
      setMessage({ ok: false, text: describeFailure(result) });
      return;
    }
    router.refresh();
  }

  if (rows.length === 0) {
    return <p className="empty-state">This menu is empty.</p>;
  }

  return (
    <div>
      {message && (
        <p className="notice notice--bad" role="alert">
          {message.text}
        </p>
      )}
      <ul className="revision-list">
        {rows.map((row, index) => (
          <li key={row.id}>
            <span>
              <Link href={`/admin/content/navigation_item/${row.id}`}>{row.label}</Link>{' '}
              <span className="small muted">
                {row.destination} {row.isExternal ? '(external)' : ''}{' '}
                {row.isVisible ? '' : '(hidden)'}
              </span>
            </span>
            <span className="row-actions">
              <button
                className="link-button"
                type="button"
                disabled={index === 0 || pending}
                onClick={() => void move(index, -1)}
                aria-label={`Move ${row.label} up`}
              >
                ↑
              </button>
              <button
                className="link-button"
                type="button"
                disabled={index === rows.length - 1 || pending}
                onClick={() => void move(index, 1)}
                aria-label={`Move ${row.label} down`}
              >
                ↓
              </button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
