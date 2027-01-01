import { afterEach, describe, expect, it } from 'vitest';
import { reportServerError } from '@/lib/observability/error-reporting';
import { getSystemHealth } from '@/lib/system-health';
import { testPool } from '../../../packages/database/tests/helpers';

afterEach(async () => {
  const pool = testPool();
  await pool.query('truncate error_event');
  await pool.end();
});

describe('system health (§46)', () => {
  it('reports every required subsystem from real probes', async () => {
    const health = await getSystemHealth();

    const checks = Object.fromEntries(health.checks.map((check) => [check.name, check.status]));
    expect(checks).toMatchObject({ database: 'ok', application: 'ok' });
    expect(Object.keys(checks).sort()).toEqual([
      'analytics',
      'application',
      'background_jobs',
      'database',
      'email',
      'errors',
      'integrations',
      'storage',
    ]);
    expect(health.checks.map((detail) => detail.name)).toEqual(Object.keys(checks));
    expect(health.database.appliedMigrations).toBeGreaterThanOrEqual(13);
    expect(health.database.ledgerPresent).toBe(true);
    expect(health.queues.dueScheduled).toBeGreaterThanOrEqual(0);
    expect(health.errors.recent).toBeGreaterThanOrEqual(0);
    expect(health.runtime.environment).toBeTruthy();
    expect(['ok', 'degraded']).toContain(health.status);
  });

  it('turns a reported error into a degraded health answer', async () => {
    reportServerError(new Error('probe failure'), {
      source: 'api',
      route: '/probe',
      method: 'GET',
    });

    let health = await getSystemHealth();
    for (let attempt = 0; attempt < 20 && health.errors.recent === 0; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 25));
      health = await getSystemHealth();
    }

    expect(health.errors.recent).toBe(1);
    expect(health.checks.find((check) => check.name === 'errors')?.status).toBe('degraded');
    expect(health.status).toBe('degraded');
  });
});
