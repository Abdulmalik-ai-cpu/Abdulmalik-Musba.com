export * from './types';
export * from './email';
export * from './webhook';

/**
 * First-party analytics has no external adapter to call: the web layer writes to
 * `analytics_event`. This declaration keeps the integration switch explicit and testable.
 */
export const firstPartyAnalytics = {
  provider: 'first-party',
  isConfigured: () => true,
  external: false,
} as const;
