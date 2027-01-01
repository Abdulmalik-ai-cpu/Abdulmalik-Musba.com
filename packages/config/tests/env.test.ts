import { afterEach, describe, expect, it } from 'vitest';
import { getServerEnv, resetEnvCache } from '../src/env';

afterEach(() => resetEnvCache());

describe('Supabase API keys', () => {
  it('reads the publishable and secret key names used by current Supabase projects', () => {
    const env = getServerEnv({
      NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_URL: 'https://server.example.supabase.co',
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
      SUPABASE_SECRET_KEY: 'sb_secret_test',
    });

    expect(env.NEXT_PUBLIC_SUPABASE_URL).toBe('https://example.supabase.co');
    expect(env.SUPABASE_URL).toBe('https://server.example.supabase.co');
    expect(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY).toBe('sb_publishable_test');
    expect(env.SUPABASE_SECRET_KEY).toBe('sb_secret_test');
  });

  it('does not alias the retired anon and service-role variable names', () => {
    const env = getServerEnv({
      NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'legacy-anon',
      SUPABASE_SERVICE_ROLE_KEY: 'legacy-service-role',
    } as NodeJS.ProcessEnv);

    expect(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY).toBeUndefined();
    expect(env.SUPABASE_SECRET_KEY).toBeUndefined();
    expect(env.SUPABASE_URL).toBeUndefined();
  });
});
