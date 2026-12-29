import { getServerEnv } from '@portfolio/config';
import {
  IntegrationToggle,
  RetryWebhooksButton,
} from '@/components/admin/integration-controls';
import { listIntegrationViews } from '@/lib/integrations';
import type { Metadata } from 'next';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Integrations',
  robots: { index: false, follow: false },
};

const TITLES = {
  EMAIL: 'Email notifications',
  ANALYTICS: 'First-party analytics',
  WEBHOOK: 'Outgoing webhooks',
} as const;

const DESCRIPTIONS = {
  EMAIL: 'Sends a notification when a contact message arrives.',
  ANALYTICS: 'Records page views without cookies or raw IP addresses.',
  WEBHOOK: 'Posts signed contact events to an endpoint you control, with retries.',
} as const;

export default async function IntegrationsPage() {
  const integrations = await listIntegrationViews();
  const env = getServerEnv();

  return (
    <>
      <section>
        <p className="small">
          <Link href="/admin">Dashboard</Link> / Integrations
        </p>
        <h1>Integrations</h1>
        <p className="muted">
          Each integration sits behind an adapter and can be switched off. Secrets stay in the
          environment; this page never displays them.
        </p>
      </section>

      {integrations.map((integration) => (
        <section className="panel" key={integration.kind} aria-labelledby={`${integration.kind}-heading`}>
          <h2 id={`${integration.kind}-heading`}>{TITLES[integration.kind]}</h2>
          <p className="muted">{DESCRIPTIONS[integration.kind]}</p>
          <dl className="definition-list">
            <dt>Provider</dt>
            <dd>{integration.provider}</dd>
            <dt>Status</dt>
            <dd className={integration.status === 'CONNECTED' ? 'status-ok' : 'status-bad'}>
              {integration.status.toLowerCase()}
            </dd>
            <dt>Detail</dt>
            <dd>{integration.detail}</dd>
          </dl>

          <IntegrationToggle kind={integration.kind} isEnabled={integration.isEnabled} />

          {integration.kind === 'EMAIL' ? (
            <p className="small muted">
              Provider key: {env.RESEND_API_KEY ? 'set' : 'not set'} · Sender:{' '}
              {env.CONTACT_FROM_EMAIL ?? 'not set'} · Recipient:{' '}
              {env.CONTACT_NOTIFICATION_EMAIL ?? 'site contact email'}
            </p>
          ) : null}

          {integration.kind === 'WEBHOOK' ? (
            <>
              <p className="small muted">
                Endpoint: {env.CONTACT_WEBHOOK_URL ? 'set' : 'not set'} · Signing secret:{' '}
                {env.CONTACT_WEBHOOK_SECRET ? 'set' : 'not set'}
              </p>
              <RetryWebhooksButton />
            </>
          ) : null}
        </section>
      ))}

    </>
  );
}
