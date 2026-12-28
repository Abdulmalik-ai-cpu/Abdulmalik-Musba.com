import type { Pool } from 'pg';
import type { SqlExecutor } from './sql';

/**
 * One unit of work across several statements (§28). A content change, its revision and its audit
 * entry either all land or none do; a half-written revision trail would be worse than no trail.
 */
export async function withTransaction<T>(
  pool: Pool,
  work: (tx: SqlExecutor) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const result = await work(client);
    await client.query('commit');
    return result;
  } catch (error) {
    try {
      await client.query('rollback');
    } catch {
      // A failed rollback leaves the connection unusable; it is released either way.
    }
    throw error;
  } finally {
    client.release();
  }
}
