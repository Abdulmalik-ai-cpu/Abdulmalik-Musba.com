# Security incident response (§113)

A practical runbook for the six situations the Master Prompt names: a compromised admin account,
stolen credentials, a malicious upload, a data breach, a compromised integration and an accidental
deletion. It assumes one owner-administrator, one database and one deployment, and it favours
actions that can be taken from a terminal in minutes.

## Ground rules

- Contain first, investigate second. Revoking a session costs nothing; leaving one open costs
  everything.
- Never destroy evidence. Read the audit trail before changing anything, and keep a copy of what
  you read: `/admin/audit`, `GET /api/v1/admin/audit` or
  `select * from audit_log order by created_at desc`.
- The audit trail stores hashed addresses and redacted metadata by design (§120). If you need to
  correlate an event with a person, use the actor email and the timestamps, not the hashes.
- Recovery is out-of-band: an operator with database access runs `auth:recover` or
  `auth:reset-mfa`. There is no "email me a link" endpoint to abuse.
- Write down the timeline as you go. The post-incident review needs it, and memory lies.

## 1. Compromised admin account

Detection signals: a `LOGIN_SUCCESS` you do not recognise on `/admin/security`, an unexpected
`PASSWORD_CHANGED`, `MFA_DISABLED`, `PRIVATE_DATA_UPDATED` or `SETTING_CHANGED` entry, or a new
session with an unfamiliar user agent.

1. From `/admin/security`, use **Sign out other sessions** — that revokes every session except the
   current one server-side, so the stolen token dies even if it is still in a browser.
2. Change the password. Every other session is revoked again by the change itself.
3. Re-enrol the second factor: `npm run auth:reset-mfa -- --email <owner>` clears the seed, then
   enrol a new authenticator from `/admin/security`.
4. Read the audit trail since the first suspicious entry and note what the account touched.
5. If the private record was read or written, treat it as a data breach (§4).

## 2. Stolen credentials (password, session cookie or PAT)

1. Password or cookie: revoke all other sessions, then change the password (see §1). The cookie is
   `HttpOnly`, `SameSite=Strict` and path-scoped, so a stolen cookie is only useful until it is
   revoked or expires.
2. Recovery token: tokens are single-use and expire after 30 minutes. Treat an exposed one as spent
   by running recovery yourself, which consumes the token you issue and invalidates nothing else.
3. GitHub token or Vercel token: revoke it at the provider, issue a new one, update the environment
   and the CI secret, then confirm the old value is rejected.
4. `AUTH_ENCRYPTION_KEY` leak: rotate it, then have the owner re-enrol the second factor, because
   the old key could decrypt the stored seed. Sessions are unaffected — they are hashed, not
   encrypted.
5. `ADMIN_IDENTIFIER_SALT` leak: rotate it. Older rows keep the old hashes; that only weakens
   correlation, never authentication.
6. `SUPABASE_SECRET_KEY` leak: revoke/rotate it in Supabase, update the server environment,
   redeploy, and review Supabase Auth users and sessions. It can mint users and change passwords.

## 3. Malicious upload

Detection signals: `MEDIA_UPLOAD_REJECTED` entries, a file that is served with the wrong type, or a
report from a visitor.

1. The uploader validates by signature, declared type, extension, size and filename before anything
   is stored (`packages/security/src/uploads`), and files are not publicly served in the MVP, so a
   rejection is the normal outcome.
2. If a file did get stored: record its `media_asset` row and id, delete it, revoke the sessions that
   uploaded it, and check the audit trail for the same actor.
3. If a file is ever served from a bucket, purge the object from storage as well as the row — the
   database delete does not touch the object store.
4. If a visitor could have downloaded it, treat it as a data breach (§4).

## 4. Data breach

1. Identify scope: which tables, which rows, whether the private record (`private_personal_data`) or
   only public content was exposed.
2. Close the vector: revoke sessions, change the password, fix the query or route, redeploy.
3. Preserve evidence: export the relevant `audit_log` rows and the deployment's access logs.
4. Rotate secrets that could have been read: `DATABASE_URL`, `AUTH_ENCRYPTION_KEY`,
   `ADMIN_IDENTIFIER_SALT`, `SUPABASE_SECRET_KEY`, provider tokens.
5. Notify affected people where the law requires it. The owner decides and records the decision.
6. Add a regression test that fails on the vector before closing the incident.

## 5. Compromised integration

1. Vercel: revoke the token, remove the deployment's secrets, redeploy from a commit you trust, then
   re-add secrets. Check the deployment list for builds you did not trigger.
2. Supabase: rotate the secret key and the database password, then restart the affected
   services. Review Auth users, sessions and password changes.
3. GitHub: revoke the personal access token and any deploy key, review recent pushes and force a
   review of anything that landed without a pull request.
4. Anything an integration could reach is compromised by association: rotate the database URL and
   the encryption key if the integration had access to them.

## 6. Accidental deletion

1. Stop writing: set `ADMIN_AREA_ENABLED=false` and scale the deployment down if the damage is
   ongoing.
2. Restore from the provider's point-in-time backup into a separate database first, verify the rows,
   then promote it. Never restore over the live database while investigating.
3. Reconcile the audit trail: deletions are audited where the code performs them, so the log tells
   you what was removed and by which actor.
4. Re-apply pending migrations with `npm run db:migrate` on the restored database before serving
   traffic.
5. Add a guard — a soft delete, a constraint or a required confirmation — so the same path cannot
   delete silently again.

## After every incident

- Write a short note: timeline, what was exposed, what was changed, what is still open.
- Convert each "we would have noticed sooner if…" into a test or a monitor. The monitoring view on
  `/admin/security` and the access log line are the two places to start.
- Review this document while the details are fresh and correct the steps that did not work.
