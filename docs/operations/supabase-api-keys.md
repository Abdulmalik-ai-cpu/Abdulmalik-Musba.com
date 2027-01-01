# Supabase API keys

Supabase is retiring the legacy `anon` and `service_role` API keys in early 2027. This repository
uses the replacement key types:

- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — the publishable key (`sb_publishable_...`). It is safe
  to expose to browser code, but it is still an access credential; do not use it for server-only
  operations.
- `SUPABASE_SECRET_KEY` — the secret key (`sb_secret_...`). It bypasses row-level security and is
  server-only. Never prefix it with `NEXT_PUBLIC_`, never send it to the browser and never commit
  it.

The legacy names `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are no longer
read by `@portfolio/config`.

## Migration steps

1. In Supabase, open **Settings → API Keys** and create a publishable key and a secret key if they
   do not already exist. Creating them does not revoke the legacy keys.
2. Put the values in the local `.env.local` and in the Vercel project environment:
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SECRET_KEY`
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `SUPABASE_URL` (optional server-side override; falls back to the public URL)
3. Redeploy the application so the new environment values are loaded.
4. Verify the feature that uses Supabase: administrator creation and password login use Supabase
   Auth. Storage is still local-only; see the deployment guide.
5. After every client and job uses the new keys, disable the legacy `anon` and `service_role` keys
   in Supabase. Disabling them before the migration is complete will break unmigrated callers.
6. If a secret key leaks, revoke that key in Supabase, issue a replacement and redeploy. Do not
   rotate the publishable key unless it is also exposed in a way that requires replacement.

## Repository status

The application ships a server-only Supabase Auth client in `packages/security/src/supabase`. It
uses `SUPABASE_SECRET_KEY` for Auth Admin operations and password verification; the key never
enters browser code. Storage still uses the local driver until the object-store milestone.

Keep the local filesystem storage driver for development. A Vercel container filesystem is
ephemeral, so production media uploads require the durable object-store driver described in the
deployment guide.
