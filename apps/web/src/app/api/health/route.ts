import { NextResponse } from 'next/server';
import { getSystemHealth } from '@/lib/system-health';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Real health check (§46, §67). Returns 503 unless the database is reachable and every
 * migration has been applied; optional services are reported honestly as degraded or not
 * configured. It never reports a status it has not verified (§131).
 */
export async function GET() {
  const timestamp = new Date().toISOString();

  try {
    const health = await getSystemHealth();
    const healthy = health.database.connected && health.database.schemaReady;
    const checks = Object.fromEntries(health.checks.map((check) => [check.name, check.status]));

    return NextResponse.json(
      {
        status: health.status,
        checks,
        details: health.checks,
        migrations: {
          applied: health.database.appliedMigrations,
          pending: health.database.pendingMigrations,
        },
        queues: health.queues,
        errors: health.errors,
        runtime: health.runtime,
        timestamp: health.generatedAt,
      },
      {
        status: healthy ? 200 : 503,
        headers: { 'Cache-Control': 'no-store' },
      },
    );
  } catch (error) {
    const notConfigured = error instanceof Error && error.name === 'DatabaseNotConfiguredError';
    const reason = notConfigured ? 'not_configured' : 'unavailable';

    return NextResponse.json(
      {
        status: 'unavailable',
        checks: { database: reason },
        timestamp,
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
