# Content portability (§69, §70)

The portfolio is the owner's digital asset. The application is one way to present it, not the
only copy. Two export paths exist; both read the same repository function and produce the same
`portfolio-export/v1` document.

## Admin export

`/admin/export` is behind the Super Admin session. It shows the populated tables and downloads:

```text
GET /api/v1/admin/export?format=json
Content-Disposition: attachment; filename="portfolio-export-YYYY-MM-DD.json"
Cache-Control: no-store
```

The response is the portable copy: content rows, relationship rows, media and document metadata,
publication history, taxonomy and the applied migration versions. Account credentials, admin
sessions, contact messages, analytics events, error rows and audit entries are deliberately
excluded. They are operational/private data, not the owner's publishable portfolio.

## Command-line export

```bash
npm run export:content -- --out exports/portfolio-2026-12-29.json
```

The CLI is useful before a migration, before leaving a host, or when the portal is unavailable
but the database is readable. It needs only `DATABASE_URL`.

## Format

```json
{
  "format": "portfolio-export/v1",
  "exportedAt": "2026-12-29T19:56:32.000Z",
  "schemaMigrations": [{ "version": "0013_operations", "name": "operations", "checksum": "…" }],
  "counts": { "project": 2, "publication": 1 },
  "tables": {
    "project": [{ "id": "…", "title": "…" }],
    "project_skill": [{ "project_id": "…", "skill_id": "…" }]
  }
}
```

- Rows are table-shaped and keep their UUIDs, foreign keys and timestamps. Relationships survive
  because both sides are exported.
- Media rows keep bucket, path, MIME type, size and checksum. The bytes are **not** embedded; back
  up the bucket separately.
- `counts` is computed from the same transaction as the rows, so a count never disagrees with the
  payload.
- Markdown fields are exported as stored. A future renderer outside this application can read
  the same source; it must escape before it emits HTML, exactly as `apps/web/src/lib/markdown.ts`
  does.
- The export is JSON only today. CSV and Markdown are reasonable future adapters over the same
  tables, not separate sources of truth.

## Import and migration (§102)

A future import is a deliberate, validated operation, not a blind SQL load:

1. Parse the export and check `format` and `schemaMigrations`.
2. Validate every row against the current Zod schemas and database constraints.
3. Map or create referenced rows (organizations, taxonomy, media) before children.
4. Write in one transaction per aggregate, preserving publication history separately.
5. Re-run the public-visibility tests and a link check after import.
6. Compare counts with the export and record the import in the audit log.

There is no public import endpoint and no HTTP endpoint that writes content outside the CMS. A
spreadsheet/CSV/Markdown importer would be a CLI using the same validation and repository rules.

## Verification

The export can be checked without the admin UI:

```bash
npm run export:content -- --out /tmp/portfolio-export.json
node -e "const d=require('/tmp/portfolio-export.json'); console.log(d.format, Object.keys(d.counts).length)"
curl -sS -H "cookie: $ADMIN_SESSION" 'https://<host>/api/v1/admin/export?format=json' | head -c 200
```

The admin endpoint returns `401` without a session and `400` for an unknown format. It never
returns contact messages or credentials.

Related: [backup and recovery](./backup-and-restore.md), [deployment](./deployment.md).
