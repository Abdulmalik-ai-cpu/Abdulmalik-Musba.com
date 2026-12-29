import 'server-only';

import { getDefaultPool, recordErrorEvent, type ErrorSource } from '@portfolio/database';

export interface ErrorReportContext {
  source: ErrorSource;
  route?: string | null;
  method?: string | null;
  statusCode?: number | null;
  requestId?: string | null;
}

/**
 * Fire-and-forget server error recording (§46). A failure to write the record must never change
 * the response, and the record itself contains no request body, query string or headers (§120).
 */
export function reportServerError(error: unknown, context: ErrorReportContext): void {
  void (async () => {
    try {
      await recordErrorEvent(getDefaultPool(), { ...context, error });
    } catch (reportingError) {
      console.error('[observability] error record could not be written', {
        name: reportingError instanceof Error ? reportingError.name : 'Unknown',
      });
    }
  })();
}
