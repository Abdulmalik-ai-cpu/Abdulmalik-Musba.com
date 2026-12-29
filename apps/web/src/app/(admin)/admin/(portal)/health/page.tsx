import { getDefaultPool, listRecentErrorEvents } from '@portfolio/database';
import { getSystemHealth } from '@/lib/system-health';
import type { Metadata } from 'next';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'System health',
  robots: { index: false, follow: false },
};

const STATUS_CLASS: Record<string, string> = {
  ok: 'status-ok',
  degraded: 'status-bad',
  unavailable: 'status-bad',
  not_configured: 'badge--archived',
};

/** Real operational status and the private error ledger (§46, §67). */
export default async function SystemHealthPage() {
  const health = await getSystemHealth();
  const errors = await listRecentErrorEvents(getDefaultPool(), 20);

  return (
    <>
      <section>
        <p className="small muted">
          <Link href="/admin">Dashboard</Link> / System health
        </p>
        <h1>System health</h1>
        <p className="muted">
          Checks run against the database, storage, configured integrations and queues on this
          request. A service that cannot be verified is not shown as healthy.
        </p>
      </section>

      <section className="panel" aria-labelledby="overall-health">
        <h2 id="overall-health">Overall</h2>
        <p>
          <strong className={STATUS_CLASS[health.status]}>{health.status}</strong>
        </p>
        <p className="small muted">
          {health.runtime.environment} · Node {health.runtime.node} · up{' '}
          {Math.floor(health.runtime.uptimeSeconds / 60)} minutes
        </p>
      </section>

      <section className="panel" aria-labelledby="health-checks">
        <h2 id="health-checks">Checks</h2>
        <dl className="definition-list">
          {health.checks.map((check) => (
            <div key={check.name}>
              <dt>{check.name.replaceAll('_', ' ')}</dt>
              <dd>
                <span className={STATUS_CLASS[check.status] ?? ''}>{check.status}</span>{' '}
                <span className="small muted">
                  {check.detail} ({check.durationMs}ms)
                </span>
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="panel" aria-labelledby="queues">
        <h2 id="queues">Queues</h2>
        <dl className="definition-list">
          <dt>Due scheduled records</dt>
          <dd>{health.queues.dueScheduled}</dd>
          <dt>Queued webhooks</dt>
          <dd>{health.queues.pendingWebhooks}</dd>
          <dt>Failed deliveries (24h)</dt>
          <dd>{health.queues.failedDeliveries24h}</dd>
          <dt>Errors (24h)</dt>
          <dd>{health.errors.recent}</dd>
        </dl>
        <p className="small">
          <Link href="/admin/integrations">Open integration switches</Link>
        </p>
      </section>

      <section className="panel" aria-labelledby="error-log">
        <h2 id="error-log">Recent errors</h2>
        {errors.length === 0 ? (
          <p className="muted">No server error has been recorded.</p>
        ) : (
          <ul className="revision-list">
            {errors.map((error) => (
              <li key={error.id}>
                <span>
                  <strong>{error.errorName}</strong>{' '}
                  {error.route ? <code>{error.route}</code> : null}
                </span>
                <span className="small muted">
                  {error.source} · {new Date(error.occurredAt).toLocaleString('en-GB')}
                </span>
                <span className="small">{error.message}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
