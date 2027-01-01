# Creating the Super Admin with Supabase Auth

The owner-run CLI creates the administrator in **Supabase Auth** first. It does not connect to
PostgreSQL during creation, so a database connection timeout cannot block the initial account.
The application role is linked afterwards by a separate SQL statement executed in the Supabase
SQL Editor.

## Prerequisites

- `database/migrations/0014_supabase_auth.sql` has been applied to the target database.
- `SUPABASE_URL` (or `NEXT_PUBLIC_SUPABASE_URL`) points at the Supabase project.
- `SUPABASE_SECRET_KEY` is set in the server environment. It must never use a `NEXT_PUBLIC_`
  prefix and must never be pasted into the repository or chat.
- `AUTH_ENCRYPTION_KEY` is set before the first MFA enrolment.
- The command is run from a trusted workstation, not from a Vercel function.

## Create the Auth user

```bash
npm run auth:create-admin -- --email owner@example.com
```

The CLI:

1. validates the email;
2. creates the Supabase Auth user with `auth.admin.createUser()`;
3. validates the returned UUID;
4. prints the generated password once;
5. prints the SQL needed to assign `SUPER_ADMIN`.

To choose the password yourself without putting it in shell history:

```bash
read -r -s -p "Admin password: " ADMIN_PASSWORD
echo
printf '%s' "$ADMIN_PASSWORD" \
  | npm run auth:create-admin -- --email owner@example.com --password-stdin
unset ADMIN_PASSWORD
```

The password policy is at least 12 characters, at most 200, not a common password, and not
containing the email-local part.

## Provision the application role

Copy the SQL printed by the CLI into the Supabase SQL Editor and run it. The output uses the
actual Auth UUID and email. An illustrative shape is:

```sql
-- Prerequisite: apply database/migrations/0014_supabase_auth.sql first.
-- This statement only links the Supabase Auth UUID to the application role.
begin;

do $$
declare
  v_auth_user_id uuid := '00000000-0000-4000-8000-000000000000'::uuid;
  v_email text := 'owner@example.com';
  v_by_auth uuid;
  v_by_email uuid;
begin
  -- The generated statement also checks auth.users when the auth schema exists.
  select id into v_by_auth from public.admin_user where auth_user_id = v_auth_user_id;
  select id into v_by_email from public.admin_user where email = lower(v_email);

  if v_by_auth is not null and v_by_email is not null and v_by_auth <> v_by_email then
    raise exception 'Auth user and email belong to different administrator rows';
  end if;

  if v_by_auth is not null then
    update public.admin_user
       set email = lower(v_email), role = 'SUPER_ADMIN', status = 'ACTIVE', password_hash = null
     where id = v_by_auth;
  elsif v_by_email is not null then
    update public.admin_user
       set auth_user_id = v_auth_user_id, role = 'SUPER_ADMIN', status = 'ACTIVE', password_hash = null
     where id = v_by_email;
  else
    insert into public.admin_user (email, auth_user_id, role, status)
    values (lower(v_email), v_auth_user_id, 'SUPER_ADMIN', 'ACTIVE');
  end if;
end
$$;

select id, email, auth_user_id, role, status
  from public.admin_user
 where auth_user_id = '00000000-0000-4000-8000-000000000000'::uuid;

commit;
```

The statement is idempotent. It links an existing legacy row with the same email rather than
creating a duplicate, and records `ADMIN_USER_CREATED` only once. It never contains the password
or the service key.

## Verify

After the SQL succeeds:

1. Open `/admin/login` on the production site.
2. Sign in with the email and password.
3. Open `/admin/security` and enrol TOTP immediately.
4. Confirm `/admin/audit` shows the expected `ADMIN_USER_CREATED`/`LOGIN_SUCCESS` activity.

## If Auth creation succeeds but SQL fails

Do **not** delete the Supabase Auth user. Keep the UUID printed by the CLI and re-run the same
SQL after fixing the cause. The SQL is safe to run again. If the SQL cannot be recovered, create
a new Auth user only after deciding what to do with the orphaned Auth user; never create a second
application row with the same email.

## Existing legacy account

A pre-Supabase `admin_user` row has `auth_user_id = null` and a local password hash. Creating an
Auth user with the same email and running the SQL links that row, clears the local hash, and
switches the account to Supabase Auth. The local password stops working; use the new generated
password and then change it from `/admin/security` if desired.

## Recovery

- Lost password: `npm run auth:recover -- --email owner@example.com`, then use `/admin/recover`.
- Lost authenticator: `npm run auth:reset-mfa -- --email owner@example.com`, then sign in and
  enrol again.
- Missing service key: the CLI refuses to start and names `SUPABASE_SECRET_KEY`; it never falls
  back to an unauthenticated create.
