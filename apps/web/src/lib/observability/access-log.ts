/**
 * API access logging (§57, §120). One line per request, carrying only what an operator needs to
 * trace traffic: a request id, the method and the path. Never the query string, the headers, the
 * body or the caller's address, so a token or an email cannot end up in the log by accident.
 */
export interface AccessLogRecord {
  type: 'api_request';
  requestId: string;
  method: string;
  path: string;
  at: string;
}

export type AccessLogSink = (record: AccessLogRecord) => void;

const writeToConsole: AccessLogSink = (record) => {
  console.info(JSON.stringify(record));
};

let sink: AccessLogSink = writeToConsole;

/** Test seam: pass `null` to restore the console sink. */
export function setAccessLogSink(next: AccessLogSink | null): void {
  sink = next ?? writeToConsole;
}

export function createRequestId(): string {
  return crypto.randomUUID();
}

export function logApiRequest(input: {
  requestId: string;
  method: string;
  path: string;
  at: Date;
}): void {
  sink({
    type: 'api_request',
    requestId: input.requestId,
    method: input.method,
    path: input.path,
    at: input.at.toISOString(),
  });
}
