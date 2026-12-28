import type { ThrottlePolicy } from '../constants';

/** Decision returned before any password is verified (§34 login protection). */
export type ThrottleDecision =
  | { allowed: true }
  | { allowed: false; reason: 'locked' | 'email' | 'ip'; retryAfterSeconds: number };

export interface ThrottleState {
  emailFailures: number;
  ipFailures: number;
  lockedUntil?: Date | null;
}

export function evaluateThrottle(
  state: ThrottleState,
  policy: ThrottlePolicy,
  now: Date,
): ThrottleDecision {
  const windowSeconds = policy.windowMinutes * 60;

  if (state.lockedUntil && state.lockedUntil.getTime() > now.getTime()) {
    return {
      allowed: false,
      reason: 'locked',
      retryAfterSeconds: Math.ceil((state.lockedUntil.getTime() - now.getTime()) / 1000),
    };
  }

  if (state.emailFailures >= policy.maxFailuresPerEmail) {
    return { allowed: false, reason: 'email', retryAfterSeconds: windowSeconds };
  }

  if (state.ipFailures >= policy.maxFailuresPerIp) {
    return { allowed: false, reason: 'ip', retryAfterSeconds: windowSeconds };
  }

  return { allowed: true };
}
