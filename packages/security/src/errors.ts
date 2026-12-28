/** Typed security failures. Every one carries an HTTP status and a stable machine code. */
export class SecurityError extends Error {
  override name = 'SecurityError';
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

/** The credentials, session or second factor were not accepted. */
export class AuthenticationError extends SecurityError {
  override name = 'AuthenticationError';

  constructor(message = 'Authentication required', code = 'authentication_required') {
    super(message, code, 401);
  }
}

/** The caller is authenticated but the role lacks the permission (§35). */
export class AuthorizationError extends SecurityError {
  override name = 'AuthorizationError';

  constructor(message = 'Not permitted', code = 'forbidden') {
    super(message, code, 403);
  }
}

/** Too many attempts inside the window (§34 rate limiting). */
export class RateLimitError extends SecurityError {
  override name = 'RateLimitError';
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number, code = 'rate_limited') {
    super('Too many attempts. Try again later.', code, 429);
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/** A state-changing request without a verifiable origin (§36 CSRF protection). */
export class CsrfError extends SecurityError {
  override name = 'CsrfError';

  constructor(message = 'Request origin could not be verified') {
    super(message, 'csrf_rejected', 403);
  }
}

/** Input that fails a policy: password strength, recovery token format, upload rules. */
export class ValidationFailureError extends SecurityError {
  override name = 'ValidationFailureError';
  readonly problems: readonly string[];

  constructor(problems: readonly string[], code = 'invalid_request') {
    super(problems.join('; ') || 'Invalid request', code, 400);
    this.problems = problems;
  }
}

/** A required secret or setting is absent; the operation must fail rather than pretend. */
export class SecurityNotConfiguredError extends SecurityError {
  override name = 'SecurityNotConfiguredError';

  constructor(setting: string) {
    super(`${setting} is not configured`, 'security_not_configured', 503);
  }
}
