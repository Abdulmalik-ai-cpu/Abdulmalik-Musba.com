'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { describeFailure, sendJson } from '@/lib/admin/client';

export interface SectionRow {
  section: string;
  isEnabled: boolean;
  displayOrder: number;
}

/** Enable or disable optional public sections (§107). A disabled section stops rendering. */
export function SectionSwitches({ sections }: { sections: SectionRow[] }) {
  const router = useRouter();
  const [rows, setRows] = useState(sections);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  function setRow(section: string, patch: Partial<SectionRow>) {
    setRows((current) =>
      current.map((row) => (row.section === section ? { ...row, ...patch } : row)),
    );
  }

  async function save() {
    if (pending) return;
    setPending(true);
    setMessage(null);
    const result = await sendJson('/api/v1/admin/sections', 'PUT', { sections: rows });
    setPending(false);
    if (!result.ok) {
      setMessage({ ok: false, text: describeFailure(result) });
      return;
    }
    setMessage({ ok: true, text: 'Section switches saved.' });
    router.refresh();
  }

  return (
    <div>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Section</th>
              <th scope="col">Enabled</th>
              <th scope="col">Order</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.section}>
                <td>{row.section}</td>
                <td>
                  <input
                    type="checkbox"
                    checked={row.isEnabled}
                    aria-label={`${row.section} enabled`}
                    onChange={(event) => setRow(row.section, { isEnabled: event.target.checked })}
                  />
                </td>
                <td>
                  <input
                    type="number"
                    min={0}
                    value={row.displayOrder}
                    aria-label={`${row.section} order`}
                    style={{ width: '6rem' }}
                    onChange={(event) =>
                      setRow(row.section, { displayOrder: Number(event.target.value) })
                    }
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {message && (
        <p
          className={`notice ${message.ok ? 'notice--ok' : 'notice--bad'}`}
          role={message.ok ? 'status' : 'alert'}
        >
          {message.text}
        </p>
      )}

      <div className="form-actions">
        <button className="button" type="button" onClick={() => void save()} disabled={pending}>
          {pending ? 'Saving…' : 'Save section switches'}
        </button>
      </div>
    </div>
  );
}
