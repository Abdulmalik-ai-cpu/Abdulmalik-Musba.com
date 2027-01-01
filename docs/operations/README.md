# Operations

| Document                                              | Purpose                                                          |
| ----------------------------------------------------- | ---------------------------------------------------------------- |
| [Backup and recovery](./backup-and-restore.md)        | §45: verified PostgreSQL dump, media, schedule, restore drill    |
| [Monitoring and health](./monitoring-and-health.md)   | §46/§67: health contract, error ledger, logs, admin view         |
| [Jobs and caching](./jobs-and-caching.md)             | §54/§68/§83: cron entry point and cache invalidation             |
| [Content portability](./content-portability.md)       | §69/§70/§102: JSON export, scope and import contract             |
| [Deployment](./deployment.md)                         | §61–§63/§115: pipeline, environments, hosting decision, rollback |
| [Supabase API keys](./supabase-api-keys.md)           | Publishable/secret key migration and legacy key retirement       |
| [Admin bootstrap](./admin-bootstrap.md)               | Supabase Auth account creation and SUPER_ADMIN provisioning      |
| [Group H report](./group-h-report.md)                 | §64/§65/§132/§133: test evidence and audit result                |
| [Production audit](../audits/production-readiness.md) | §132/§133: item-by-item evidence and honest limits               |

Provider setup is in [infrastructure/README.md](../../infrastructure/README.md).
`docs/security/incident-response.md` remains the recovery runbook for security incidents.
