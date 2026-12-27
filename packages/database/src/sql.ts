import type { QueryResult, QueryResultRow } from 'pg';

/**
 * Minimal database port. Repositories depend on this interface, never on `pg` directly, so a
 * different driver can replace it without rewriting domain code (§60).
 */
export interface SqlExecutor {
  query<R extends QueryResultRow = QueryResultRow>(
    sql: string,
    values?: unknown[],
  ): Promise<QueryResult<R>>;
}
