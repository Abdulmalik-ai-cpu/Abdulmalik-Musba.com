/**
 * Server-side error tracking (§46). Next calls this for errors that leave a route or page, so
 * uncaught failures reach the private `error_event` ledger without a third-party dependency.
 */
export async function onRequestError(
  error: unknown,
  request: { path?: string; method?: string },
  context: {
    routerKind?: string;
    routePath?: string;
    routeType?: string;
  },
): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;

  try {
    const { getDefaultPool, recordErrorEvent } = await import('@portfolio/database');
    await recordErrorEvent(getDefaultPool(), {
      source: 'page',
      error,
      route: context.routePath ?? request.path ?? null,
      method: request.method ?? null,
      statusCode: null,
    });
  } catch (reportingError) {
    console.error('[observability] request error could not be recorded', {
      name: reportingError instanceof Error ? reportingError.name : 'Unknown',
    });
  }
}
