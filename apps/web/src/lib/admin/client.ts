export interface ApiFailure {
  ok: false;
  code: string;
  message?: string;
  problems?: string[];
  status: number;
}

export type ApiResult<T> = { ok: true; data: T } | ApiFailure;

/**
 * One fetch helper for the portal's client components. It never throws on a coded error, so a
 * component can show the reason instead of a blank failure (§77, §78).
 */
export async function sendJson<T>(
  url: string,
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  body?: unknown,
): Promise<ApiResult<T>> {
  const response = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'same-origin',
  });

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const failure = (payload ?? {}) as { error?: string; message?: string; problems?: string[] };
    return {
      ok: false,
      status: response.status,
      code: failure.error ?? 'request_failed',
      message: failure.message,
      problems: failure.problems,
    };
  }

  return { ok: true, data: (payload as { data?: T } | null)?.data ?? (null as T) };
}

export function describeFailure(failure: ApiFailure): string {
  if (failure.problems?.length) return failure.problems.join('; ');
  if (failure.message) return `${failure.message} (${failure.code})`;
  return failure.code;
}
