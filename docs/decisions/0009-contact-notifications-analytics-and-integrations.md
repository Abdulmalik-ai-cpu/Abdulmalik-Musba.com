# 0009 — Contact, notifications, analytics and integrations

Status: accepted.

## Context

Group F adds the private contact workflow (§43), durable notifications (§44), signed outgoing
webhooks (§56), first-party analytics (§42) and adapter-based integrations (§30–§31). It also has
to respect the content-truth rule (§40) and leave optional AI surfaces unbuilt (§41, §96–§98).

The public site and portal already share one PostgreSQL database and one set of repositories
(0003, 0007). The question here is how to accept untrusted visitor input, deliver side effects
without making a third party the source of truth, and report traffic without inventing numbers.

## Decisions

### The inbox is the source of truth

`contact_message` stores the message, the workflow status and the notification timestamp. Only
the Super Admin API and portal read it; no public endpoint returns a message. The public
`POST /api/v1/contact` route validates a bounded schema, checks the request origin and runs the
spam checks before it writes anything.

The database write is one transaction: the message, the in-app notification and the accepted
attempt land together. Email and webhook delivery run afterwards against the same message. A
provider outage can therefore delay a notification, but it cannot lose the submission or make the
visitor submit twice. The visitor receives the same generic `202` whether email is configured or
not, so the response never leaks integration state.

### Spam protection is layered and counted

The form carries a hidden `website` field and a fill-time value. The server rejects a filled
honeypot or an implausibly fast (or stale) submission with the same accepted response a bot would
otherwise learn from. Every attempt, accepted or rejected, is recorded by hashed IP in
`contact_attempt`, which drives a configurable window and threshold. Optional Cloudflare Turnstile
adds a challenge when the owner configures a site key and secret.

The raw IP address is never stored. The attempt table keeps a salted hash only, and the message
keeps the same hash so the inbox can be audited without retaining personal network data (§112).

### Notifications are durable rows, with adapters for delivery

`notification` is the durable in-app channel: a contact submission always creates one, and
`/admin/notifications` reads it even when every external provider is off. `notification_delivery`
records the per-channel outcome (`SENT`, `SKIPPED`, `FAILED`) and attempts, so "not configured" is
visible instead of being presented as success.

Email and webhook providers sit behind the contracts in `packages/integrations`. The database
stores only the adapter kind, whether it is enabled and its last status; API keys, sender
addresses and webhook secrets stay in the environment. A missing provider configuration makes the
integration `MISCONFIGURED` and the delivery `SKIPPED` or `FAILED`, never `SENT`.

### Webhooks are signed, queued and bounded

Contact events are written to `webhook_delivery` before the HTTP adapter is called. The adapter
signs `<timestamp>.<exact body>` with HMAC-SHA256 and sends the event, timestamp and signature
headers. Receivers can reject stale or altered payloads. Delivery uses a bounded backoff; the
queue stops after five attempts, and the admin retry endpoint processes due rows. A failed
delivery remains visible with its last error.

### Analytics is first-party and has no fallback truth

`/api/v1/analytics/event` accepts a pathname only. The server drops admin, API, preview and
query-string paths, hashes the request facts with a daily salt and stores the path, optional
referrer host and hash. There is no cookie, no raw IP and no cross-day visitor identity.

The public beacon is rendered only while the analytics adapter is enabled. `/admin/analytics`
returns `connected: false` and an unavailable panel when it is off; it does not show zeroes that
could be mistaken for measured traffic. When it is on but no event exists, the page says so.

### AI, MCP, SDK and CLI remain out of scope

No AI assistant, MCP tool, SDK or public CLI is exposed. The content-truth boundary (§40–§41) and
the retrieval boundary (§96–§98) are documented for later work, not implemented behind a hidden
flag. Nothing in the portal advertises them.

### Privacy text follows the data that exists

The contact form states what it stores and why. First-party analytics sets no cookie, so there is
no consent banner for it. The only cookie is the strictly necessary Super Admin session. A full
privacy policy or terms page is left to the owner's real legal text rather than invented here
(§111).

## Costs

- Delivery after commit is at-least-once for email and webhooks. Receivers should use the event id
  or message id for idempotency; the queue does not claim exactly-once delivery.
- The rate-limit ledger grows with every attempt. It is indexed by hash and time and needs a
  retention job in operations (Group G).
- A single analytics adapter is enough for launch. A third-party provider would need another
  adapter and an explicit consent model; the first-party path deliberately avoids cookies.
- The contact inbox is private application data, not a legal record. Deleting or archiving a
  message does not remove the corresponding audit entry, by design.
