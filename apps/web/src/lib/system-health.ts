import 'server-only';

import { getServerEnv } from '@portfolio/config';
import {
  checkDatabaseHealth,
  countRecentErrorEvents,
  getDefaultPool,
  getOperationalQueues,
  listIntegrations,
  type DatabaseHealth,
  type OperationalQueues,
} from '@portfolio/database';
import type { IntegrationKind } from '@portfolio/domain';
import { getStorage } from '@/lib/storage';
import { integrationStatusFor } from '@/lib/integrations';

export type HealthStatus = 'ok' | 'degraded' | 'unavailable' | 'not_configured';

export interface HealthCheck {
  name: string;
  status: HealthStatus;
  detail: string;
  durationMs: number;
}

export interface SystemHealth {
  status: 'ok' | 'degraded' | 'unavailable';
  checks: HealthCheck[];
  database: {
    connected: boolean;
    schemaReady: boolean;
    ledgerPresent: boolean;
    appliedMigrations: number;
    pendingMigrations: number | null;
  };
  queues: OperationalQueues;
  errors: { recent: number };
  runtime: { environment: string; uptimeSeconds: number; node: string };
  generatedAt: string;
}

/** Says which migration work is outstanding, so the message is actionable rather than a label. */
function migrationDetail(health: DatabaseHealth): string {
  if (!health.ledgerPresent) {
    return 'Database is reachable but has no migration ledger. Run `npm run db:migrate`.';
  }
  if (health.pendingMigrations === null) {
    return 'Database is reachable but not fully migrated. Run `npm run db:migrate`.';
  }
  if (health.pendingMigrations === 0) {
    return 'The migration ledger is empty. Run `npm run db:migrate`.';
  }
  return `Database is reachable; ${health.pendingMigrations} migration(s) pending. Run \`npm run db:migrate\`.`;
}

async function measure(
  name: string,
  check: () => Promise<{ status: HealthStatus; detail: string }>,
): Promise<HealthCheck> {
  const started = performance.now();
  try {
    const result = await check();
    return { name, ...result, durationMs: Math.round(performance.now() - started) };
  } catch (error) {
    return {
      name,
      status: 'unavailable',
      detail: error instanceof Error ? error.message : 'Check failed',
      durationMs: Math.round(performance.now() - started),
    };
  }
}

function integrationCheck(
  kind: IntegrationKind,
  enabled: boolean,
): { status: HealthStatus; detail: string } {
  const state = integrationStatusFor(kind, enabled);
  if (!enabled) return { status: 'not_configured', detail: 'Switched off.' };
  if (state.status === 'CONNECTED') return { status: 'ok', detail: state.detail };
  return { status: 'unavailable', detail: state.detail };
}

/**
 * Every check performs work against the real system (§67). Optional services are reported as
 * not configured; an enabled but misconfigured adapter is unavailable, not a green tick.
 */
export async function getSystemHealth(): Promise<SystemHealth> {
  const env = getServerEnv();
  let db: ReturnType<typeof getDefaultPool> | null = null;
  try {
    db = getDefaultPool();
  } catch {
    db = null;
  }

  let database: SystemHealth['database'] = {
    connected: false,
    schemaReady: false,
    ledgerPresent: false,
    appliedMigrations: 0,
    pendingMigrations: null,
  };
  const databaseCheck = db
    ? await measure('database', async () => {
        const health = await checkDatabaseHealth(db);
        database = health;
        if (!health.connected) return { status: 'unavailable', detail: 'Database is unreachable.' };
        if (!health.schemaReady) {
          return { status: 'unavailable', detail: migrationDetail(health) };
        }
        return {
          status: 'ok',
          detail: `Connected; ${health.appliedMigrations} migrations applied.`,
        };
      })
    : {
        name: 'database',
        status: 'unavailable' as const,
        detail: 'DATABASE_URL is not configured.',
        durationMs: 0,
      };

  const storageCheck = await measure('storage', async () => {
    const { storage, bucket, root } = getStorage();
    const found = await storage.exists(bucket, 'health-probe');
    return {
      status: 'ok',
      detail: `Storage is reachable at ${root} (${bucket}); probe ${found ? 'present' : 'absent'}.`,
    };
  });

  const integrationRows = await (async () => {
    if (!db) return [];
    try {
      return await listIntegrations(db);
    } catch {
      return [];
    }
  })();
  const integrationFor = (kind: IntegrationKind) =>
    integrationRows.find((row) => row.kind === kind);

  const emailCheck = await measure('email', async () =>
    integrationCheck('EMAIL', integrationFor('EMAIL')?.isEnabled ?? false),
  );

  const integrationsCheck = await measure('integrations', async () => {
    const enabled = integrationRows.filter((row) => row.isEnabled);
    if (enabled.length === 0) {
      return { status: 'not_configured', detail: 'No integration is switched on.' };
    }
    const broken = enabled.filter(
      (row) => integrationStatusFor(row.kind, row.isEnabled).status !== 'CONNECTED',
    );
    if (broken.length > 0) {
      return {
        status: 'degraded',
        detail: `${broken.map((row) => row.kind).join(', ')} enabled but not connected.`,
      };
    }
    return { status: 'ok', detail: `${enabled.length} integration(s) connected.` };
  });

  const analyticsCheck = await measure('analytics', async () =>
    integrationCheck('ANALYTICS', integrationFor('ANALYTICS')?.isEnabled ?? false),
  );

  let queues: OperationalQueues = {
    dueScheduled: 0,
    pendingWebhooks: 0,
    failedDeliveries24h: 0,
  };
  const jobsCheck = await measure('background_jobs', async () => {
    if (!db) throw new Error('Database is not configured.');
    queues = await getOperationalQueues(db);
    const status: HealthStatus = queues.failedDeliveries24h > 0 ? 'degraded' : 'ok';
    return {
      status,
      detail: `${queues.dueScheduled} due scheduled record(s), ${queues.pendingWebhooks} queued webhook(s), ${queues.failedDeliveries24h} failed delivery/deliveries in 24h.`,
    };
  });

  let recentErrors = 0;
  const errorsCheck = await measure('errors', async () => {
    if (!db) throw new Error('Database is not configured.');
    recentErrors = await countRecentErrorEvents(db, 24);
    return {
      status: recentErrors > 0 ? 'degraded' : 'ok',
      detail:
        recentErrors === 0
          ? 'No server error was recorded in the last 24 hours.'
          : `${recentErrors} server error(s) recorded in the last 24 hours.`,
    };
  });

  const applicationCheck = await measure('application', async () => ({
    status: 'ok',
    detail: `The ${env.NODE_ENV} web process is responding.`,
  }));

  const checks = [
    databaseCheck,
    applicationCheck,
    storageCheck,
    emailCheck,
    integrationsCheck,
    analyticsCheck,
    jobsCheck,
    errorsCheck,
  ];

  const status: SystemHealth['status'] = !database.connected
    ? 'unavailable'
    : checks.some((check) => check.status === 'unavailable' || check.status === 'degraded')
      ? 'degraded'
      : 'ok';

  return {
    status,
    checks,
    database,
    queues,
    errors: { recent: recentErrors },
    runtime: {
      environment: env.NODE_ENV,
      uptimeSeconds: Math.round(process.uptime()),
      node: process.version,
    },
    generatedAt: new Date().toISOString(),
  };
}
