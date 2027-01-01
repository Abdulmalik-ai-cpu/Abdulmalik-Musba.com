/** Session, challenge and throttling defaults (§34). All are minutes unless stated otherwise. */
export const SESSION_COOKIE_NAME = 'portfolio_admin_session';

export const DEFAULT_SESSION_ABSOLUTE_MINUTES = 12 * 60;
export const DEFAULT_SESSION_IDLE_MINUTES = 30;
export const DEFAULT_LOGIN_CHALLENGE_MINUTES = 5;
export const DEFAULT_RECOVERY_TOKEN_MINUTES = 30;

/**
 * Accepted TOTP drift, in 30-second steps, either side of the server clock. One step absorbs a slow
 * request or a small clock difference; anything wider starts to accept codes the authenticator
 * itself no longer shows, so two steps is the ceiling.
 */
export const DEFAULT_TOTP_WINDOW = 1;
export const MAX_TOTP_WINDOW = 2;

/** Session rows are touched at most once per interval to avoid a write per request. */
export const SESSION_TOUCH_INTERVAL_SECONDS = 60;

export interface ThrottlePolicy {
  windowMinutes: number;
  maxFailuresPerEmail: number;
  maxFailuresPerIp: number;
  lockAfterFailures: number;
  lockMinutes: number;
}

export const DEFAULT_THROTTLE_POLICY: ThrottlePolicy = {
  windowMinutes: 15,
  maxFailuresPerEmail: 5,
  maxFailuresPerIp: 25,
  lockAfterFailures: 10,
  lockMinutes: 15,
};
