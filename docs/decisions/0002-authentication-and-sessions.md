# 0002 — Authentication and session model (Group B)

Status: accepted; password storage and account creation are superseded in part by
[0013](./0013-supabase-auth.md). TOTP, sessions, throttling, recovery and audit remain in force.

## Context

Sub-Master B asks for one protected admin area: a single Super Admin, a password plus a second
factor, server-side sessions, throttling, an audit trail, a recovery path that does not depend on
email delivery, safe uploads, and privacy for anything the owner marks private. The site has one
operator and no user registration, so every mechanism has to stay operable by one person without
an identity provider.

## Decisions

### One account, created by a CLI, never by the application

An administrator row exists only because the owner ran `npm run auth:create-admin`. No endpoint
creates accounts, no migration seeds one, and the role enum currently has exactly one member.
This removes the largest attack surface of any CMS — account creation — at the cost of a manual
step that the owner performs once.

### Server-side sessions with hashed tokens

The cookie carries an opaque 256-bit value; the database stores only its SHA-256 hash. Sessions
are rows, so logout, password change and "revoke everything else" take effect on the next request
instead of when a JWT would have expired. Absolute and idle limits are separate columns, because
one protects against a stolen cookie and the other against a forgotten browser.

Alternatives rejected: signed JWT cookies (cannot be revoked promptly, need a blocklist anyway),
cookie-encoded claims (leak content, hard to audit).

### Two limits, evaluated against the application clock

`ADMIN_SESSION_ABSOLUTE_MINUTES` bounds total life, `ADMIN_SESSION_IDLE_MINUTES` bounds inactivity.
Both timestamps are written from the application clock. Using the database clock instead would
mean two clocks decide one policy, and the integration tests would have to bend time around
`now()`.

### Password hashing with scrypt at the current parameters (legacy)

This section records the Group B decision. New administrator passwords are owned by Supabase
Auth under [0013](./0013-supabase-auth.md). Legacy rows still use scrypt (N=2^15, r=8, p=1) in
the Node standard library until the owner links them to an Auth UUID. The stored record carries
its own parameters; verifying a hash written with weaker parameters succeeds and re-hashes.

### TOTP, encrypted at rest, with replay protection

A second factor is required as soon as it is enrolled. The seed is encrypted with AES-256-GCM
under `AUTH_ENCRYPTION_KEY`, so a database dump alone does not produce valid codes. Accepted
counters are stored, so a code cannot be replayed inside its 30-second window. Without the key the
portal still works but enrolment returns 503 — failing closed only where it matters.

Alternatives rejected: storing the seed in clear (a leaked backup becomes a login), emailing codes
(adds a mail provider, and the recovery path already proves mail is not needed).

### Throttle at the ledger, lock at the account

Every attempt is recorded with a hashed email and a hashed IP. Five failures in fifteen minutes
from either dimension answer 429 with `Retry-After`; ten consecutive account failures lock the
account for fifteen minutes. The per-IP dimension also protects a _different_ email from being
guessed at from one address.

### Recovery that is out-of-band by design

No endpoint mints recovery tokens. The owner runs a CLI command against the server, receives a
256-bit token once, and types it into `/admin/recover` with a new password. Tokens are stored
hashed, expire in thirty minutes, are consumed atomically, and revoke every session on use.

The alternative — a "forgot password" form — would create an anonymous entry point whose only
purpose is sending mail this project cannot send, so it would either lie to the visitor or leak
whether an account exists.

### Authorization as explicit permissions

Routes ask for a permission (`admin.access`, `security.manage`, `media.upload`, `audit.read`, …)
rather than checking a role name. One role holds them all today; the indirection costs nothing and
means Group C can give a narrower role the content permissions without touching the guard.

### CSRF by origin, not by token

Admin state changes are `fetch` calls from the same origin with a `SameSite=Strict` cookie.
Requiring an `Origin` (or `Referer`-equivalent) header that matches the served host blocks the
cross-site cases that matter, and a missing header is treated as a rejection. A double-submit
token would add a second mechanism to keep in sync for the same guarantee.

### Content-Security-Policy with a nonce

`src/middleware.ts` builds a per-request policy with a nonce and `strict-dynamic`; Next.js stamps
its own inline bootstrap scripts with that nonce. This keeps `script-src` free of
`'unsafe-inline'` while still working with React Server Components.

### Uploads are validated before storage exists

The intake endpoint rejects extension/MIME disagreement, oversized files and magic-byte mismatch
before anything else. Storage is not provisioned yet (no Supabase project), so a valid file
receives 503 `storage_not_configured` and the audit trail records both outcomes. Refusing an
upload is honest; storing it somewhere temporary and forgetting would not be.

## Consequences

- The owner must keep three things safe: the password, the authenticator and the encryption key.
  Losing the key loses only MFA enrolment, not the account.
- Losing the recovery token means running the CLI again — the account is not locked out.
- Sessions cost one indexed lookup per admin request, which is acceptable at this scale.
- Multi-account administration would require invitations, per-account throttling and role
  administration; none of that exists, and adding it would be a new decision record.
