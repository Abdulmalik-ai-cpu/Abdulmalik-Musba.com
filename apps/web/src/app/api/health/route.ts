import {
  DatabaseNotConfiguredError,
  checkDatabaseHealth,
  getDefaultPool,
} from '@portfolio/database';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Real health check (§46, §67). Returns 503 unless the database is reachable and every
 * migration has been applied; it never reports a status it has not verified (§131).
 */
export async function GET() {
  const timestamp = new Date().toISOString();

  try {
    const health = await checkDatabaseHealth(getDefaultPool());
    const healthy = health.schemaReady;

    return NextResponse.json(
      {
        status: healthy ? 'ok' : 'degraded',
        checks: { database: 'ok' },
        migrations: { applied: health.appliedMigrations },
        timestamp,
      },
      {
        status: healthy ? 200 : 503,
        headers: { 'Cache-Control': 'no-store' },
      },
    );
  } catch (error) {
    const reason = error instanceof DatabaseNotConfiguredError ? 'not_configured' : 'error';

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
