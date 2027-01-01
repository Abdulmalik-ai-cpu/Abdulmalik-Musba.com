# Security architecture (Group B)

Status: implemented in `packages/security`, `database/migrations/0008_security.sql` and
`0014_supabase_auth.sql`, and the `/admin` + `/api/v1/admin` surfaces of `apps/web`.

## Trust boundaries

| Boundary          | Rule                                                                                                                                                 |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browser → site    | Every state-changing admin request must carry an `Origin` matching the served host. A missing or foreign `Origin` is rejected (403 `csrf_rejected`). |
| Site → database   | Only server code holds `DATABASE_URL`. No repository is imported by a client component.                                                              |
| Session → request | A cookie holds an opaque 256-bit token. The database stores its SHA-256 hash only.                                                                   |
| Secrets → logs    | Emails and IP addresses are hashed with `ADMIN_IDENTIFIER_SALT` before they are written; audit metadata is redacted recursively.                     |
| Visitor → inbox   | Contact input is validated, origin-checked, spam-checked and rate-limited before a private row is written; no public endpoint reads it back.         |
| Site → provider   | Supabase Auth owns administrator passwords; email and webhook providers sit behind adapters. Secrets stay server-side.                              |

## The single account

There is one administrative identity, role `SUPER_ADMIN`. New accounts are created only by the
owner-run CLI through the Supabase Auth Admin API, never by an HTTP endpoint and never seeded by
a migration. The CLI emits a separate, idempotent SQL statement that links the Auth UUID to the
`admin_user` role row. A second account cannot be created through the application.

## Login

1. `POST /api/v1/admin/auth/login` checks the origin, then the throttle ledger, then the password.
2. For a linked account, the password is verified by Supabase Auth using the server-only secret
   key. Supabase Auth owns the password hash and the password-change operation.
3. Legacy rows created before Supabase Auth keep the local scrypt verification path until the
   owner links them with the provisioning SQL. Linked rows never fall back to a local hash.
4. An unknown email is still verified against a dummy local hash, so response time does not reveal
   whether the account exists. The attempt is recorded as `UNKNOWN_EMAIL`.
5. With a second factor enrolled, the response is `mfa_required` with a single-use challenge
   token (5 minutes). The application session cookie is issued only after a valid TOTP code.
6. The session cookie is `HttpOnly`, `SameSite=Strict`, `Path=/`, `Secure` in production, and
   expires with the absolute session limit.

## Session lifetime

Sessions are server-side rows, so revocation is immediate.

- Absolute limit: `ADMIN_SESSION_ABSOLUTE_MINUTES` (default 720).
- Idle limit: `ADMIN_SESSION_IDLE_MINUTES` (default 30), refreshed at most once per minute of use.
- Expiry is recorded (`revoked_reason = absolute_expiry | idle_timeout`) and audited.
- A password change or reset revokes every other session of the account.
- `DELETE /api/v1/admin/sessions` revokes every other session on demand.

Session age is computed from the application clock, not the database clock, so both limits behave
the same way in every environment.

## Second factor

- TOTP, RFC 6238, 6 digits, 30-second period, SHA-1, one step of drift.
- The seed is generated on the server and stored encrypted with AES-256-GCM under
  `AUTH_ENCRYPTION_KEY`. Without the key, enrolment fails with 503 rather than storing a seed in
  clear.
- Enrolment is two-step: start (secret returned once) and confirm (a code must match). The
  pending secret is stored separately until confirmed.
- Replay protection: each accepted code's counter is stored; a code from the same or an earlier
  step is refused (`MFA_REPLAYED`).
- A lost authenticator is cleared by `npm run auth:reset-mfa`, which also revokes all sessions.

## Throttling and lockout

The ledger `admin_login_attempt` records the email hash, IP hash, outcome and time.

- 5 failures per email **or** per IP address in 15 minutes → 429 `rate_limited` with `Retry-After`.
- 10 consecutive failures on the account → lock for 15 minutes → 429 `account_locked`.
- A successful login resets the failure counter.

## Sign-in monitoring

`/admin/security` shows the ten most recent attempts from the ledger with their outcome, time and
a truncated source hash, plus the number of failures in the last 24 hours. From three failures up
the page raises a warning that names the two actions worth taking — change the password, revoke the
sessions. Successful sign-ins are recorded too, so "was that me?" has an answer.

## Audit trail

`audit_log` is append-only and written by the service, not by the client.

- Recorded actions include `LOGIN_SUCCESS`, `LOGIN_FAILED`, `LOGIN_BLOCKED`, `MFA_ENROLLED`,
  `MFA_FAILED`, `MFA_DISABLED`, `LOGOUT`, `SESSION_EXPIRED`, `SESSION_REVOKED`,
  `PASSWORD_CHANGED`, `PASSWORD_RESET`, `RECOVERY_TOKEN_ISSUED`, `ADMIN_USER_CREATED`,
  `MEDIA_UPLOAD_VALIDATED`, `MEDIA_UPLOAD_REJECTED`.
- Metadata is redacted on the way in: keys matching `password|secret|token|authorization|cookie`
  (and any `*_hash` value that looks like a credential) are replaced with `[redacted]`.
- Where a change has a before and an after, the entry carries both — as shape, not content: the
  private record logs which fields were filled before and after an edit, never their values.
- The trail is readable at `/admin/audit` and `GET /api/v1/admin/audit` by an authorized session.

## Account recovery

Recovery is deliberately out-of-band: there is no "email me a link" endpoint, because no mail
provider is configured for administrative mail and an endpoint that mints tokens would be an
anonymous entry point.

1. The owner runs `npm run auth:recover -- --email <address>` on the server.
2. A 256-bit token is printed once; only its hash is stored, with a 30-minute expiry.
3. The token is typed at `/admin/recover` (never placed in a URL) together with a new password.
4. For a linked account, the new password is written through the Supabase Auth Admin API. The
   token is consumed atomically, so a second use fails, and every session is revoked.

## Authorization

Permissions are explicit:

| Permission            | Grants                                                     |
| --------------------- | ---------------------------------------------------------- |
| `admin.access`        | Read the portal and its own session                        |
| `security.manage`     | Change password, manage the second factor, revoke sessions |
| `content.read`        | Read drafts and private records                            |
| `content.write`       | Create and edit content (Group C)                          |
| `media.upload`        | Submit files to the upload intake                          |
| `audit.read`          | Read the audit trail                                       |
| `settings.write`      | Site settings (Group D)                                    |
| `contact.read`        | Read the private contact inbox                             |
| `contact.write`       | Change a contact message's workflow status                 |
| `analytics.read`      | Read first-party analytics totals                          |
| `integrations.manage` | Switch an integration adapter on or off                    |

`SUPER_ADMIN` holds all of them today; the check runs on every admin API call, so narrowing the
role later is a one-line change.

## Uploads

`POST /api/v1/admin/media/uploads` is the only intake.

- Rejected before anything is stored: extension/MIME disagreement, oversized files, unknown
  kinds, and files whose magic bytes contradict their declared type (for example an executable
  renamed to `.png`).
- Images: PNG, JPEG, WebP, AVIF up to 10 MiB. Documents: PDF and DOCX up to 25 MiB.
- File names are sanitized; the stored name never trusts the client.
- Storage itself needs the Supabase project (D2), which is not provisioned yet. A valid file is
  therefore answered with 503 `storage_not_configured` — the endpoint refuses rather than
  pretending the upload succeeded.
- Malware scanning (§37) is a decision, not an omission: until a bucket exists nothing is written,
  and the scan hook belongs at the storage milestone, where it runs between the signature check and
  the object write. Recorded here so the gap is visible rather than forgotten.
- When storage lands, files are private objects served through short-lived signed URLs, never a
  public bucket path, and the audit entry for an upload records the id and the type, not the bytes.

## Transport hardening

- A per-request Content-Security-Policy with a nonce (`src/middleware.ts`), `strict-dynamic` for
  scripts, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`.
- `Strict-Transport-Security`, `X-Content-Type-Options`, `Referrer-Policy`,
  `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `X-Frame-Options: DENY`.
- `/admin` and `/api/v1/admin` are `no-store` and `noindex`.
- Error responses carry a code, never a stack trace or a query.
- Every API request is logged once as a JSON line — request id, method, path, time — and answered
  with the same `x-request-id`. The query string, headers, body and caller address are deliberately
  absent, so a token in a URL cannot reach the log (§57, §120).

## Privacy

- Public reads never select private or personal columns; the identity endpoint returns a
  purpose-built shape.
- Administrative emails and IP addresses are stored as keyed hashes (HMAC-SHA-256).
- The only place a password exists in clear is the request body of a login, change or reset; it
  is never logged, stored in an application table or included in an audit entry. Supabase Auth
  owns the hash for linked accounts.
- Contact messages are private rows. The public route never echoes them, and the admin API
  requires `contact.read` or `contact.write`. A raw visitor IP is never stored; the message and
  attempt ledger keep a salted hash only.
- First-party analytics stores a pathname, optional referrer host and a daily visitor HMAC. It
  writes no cookie, keeps no raw address and drops query strings, admin paths, preview paths and
  API paths before storage.
- The only cookie the public site sets is the strictly necessary Super Admin session. The contact
  form states what it stores; there is no analytics consent banner because there is no tracking
  cookie to consent to.

## Configuration

| Variable                               | Required    | Purpose                                                |
| -------------------------------------- | ----------- | ------------------------------------------------------ |
| `DATABASE_URL`                         | yes         | Session, audit and throttle storage                    |
| `AUTH_ENCRYPTION_KEY`                  | for MFA     | 32-byte key, base64 or hex (`openssl rand -base64 32`) |
| `ADMIN_IDENTIFIER_SALT`                | recommended | Keyed hashing of emails and IPs                        |
| `ADMIN_SESSION_ABSOLUTE_MINUTES`       | no (720)    | Absolute session lifetime                              |
| `ADMIN_SESSION_IDLE_MINUTES`           | no (30)     | Idle session lifetime                                  |
| `ADMIN_AREA_ENABLED`                   | no (false)  | Whether `/admin` is reachable at all                   |
| `NEXT_PUBLIC_SITE_URL`                 | recommended | Allowed origin and cookie `Secure` decision            |
| `NEXT_PUBLIC_SUPABASE_URL`             | no          | Public Supabase project URL                            |
| `SUPABASE_URL`                         | for auth    | Server-side Supabase URL; falls back to public URL     |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | no          | Public Supabase key; safe to expose                    |
| `SUPABASE_SECRET_KEY`                  | for auth    | Supabase secret key; server-only, never public         |
| `RESEND_API_KEY`                       | no          | Email notification adapter provider key                |
| `CONTACT_FROM_EMAIL`                   | no          | Verified sender for notification email                 |
| `CONTACT_NOTIFICATION_EMAIL`           | no          | Owner inbox; falls back to the site contact email      |
| `CONTACT_WEBHOOK_URL`                  | no          | Signed outgoing webhook destination                    |
| `CONTACT_WEBHOOK_SECRET`               | no          | HMAC key for outgoing webhook signatures               |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`       | no          | Shows the optional Turnstile widget                    |
| `TURNSTILE_SECRET_KEY`                 | no          | Verifies Turnstile tokens server-side                  |
| `CONTACT_RATE_LIMIT_WINDOW_MINUTES`    | no (10)     | Contact abuse window                                   |
| `CONTACT_RATE_LIMIT_MAX`               | no (5)      | Attempts allowed in the window                         |

## Operational commands

```bash
npm run auth:create-admin -- --email owner@example.com   # Supabase Auth + SQL output; no DB connection
npm run auth:create-admin -- --email owner@example.com --password-stdin < secret.txt
npm run auth:recover -- --email owner@example.com        # prints a single-use token
npm run auth:reset-mfa -- --email owner@example.com      # clears a lost authenticator
```

See [admin bootstrap](../operations/admin-bootstrap.md) for the production sequence and SQL
provisioning step.

## Tests that hold this together

- `packages/security/tests/*` — password policy, TOTP, tokens, crypto, CSRF, uploads, throttle,
  legacy authentication, Supabase Auth creation/provisioning, and the full authentication service
  against a real database.
- `apps/web/tests/admin-route-guards.test.ts` — reads the route tree and fails if an admin handler
  is added without a session/permission guard or an origin check.
- `apps/web/tests/admin-api.test.ts` — drives the real route handlers: CSRF rejection, 401s,
  hardened cookie, rate limiting, logout revocation, unsafe upload rejection.
- `apps/web/tests/security-cookies.test.ts` — cookie flags and secure-context decision.
- `apps/web/tests/access-log.test.ts` — one log line per API request, none for pages, and no
  query, header or body content in the record.
- `apps/web/tests/contact-api.test.ts` — contact storage, in-app notification, spam filters,
  rate limiting, origin rejection and the analytics adapter switch.
- `apps/web/tests/admin-contact-api.test.ts` — authenticated inbox, audited status changes,
  adapter status reporting and unavailable analytics.
- `packages/integrations/tests/adapters.test.ts` — email provider behaviour, webhook signatures
  and bounded retries.

## Known gaps (by design, not by accident)

- Multi-account administration, invitations and password reset email: one owner only.
- WebAuthn/passkeys and recovery codes: TOTP only.
- Upload storage, malware scanning and signed URLs: blocked on the Supabase project (D2).
- Identity-provider SSO and rate limiting per IP at the edge: out of scope for the single-owner
  site.

## Incident response

The runbook for a compromised account, stolen credentials, a malicious upload, a data breach, a
compromised integration and an accidental deletion lives in
[`docs/security/incident-response.md`](../security/incident-response.md) (§113).
