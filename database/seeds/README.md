# Seeds

Empty on purpose.

The site must ship without invented content: no sample biography, project, publication or
achievement, and no demo administrator. The public pages show an explicit empty state until the
owner enters real data through the portal, and the first administrator is created by
`npm run auth:create-admin -- --email <address>`, never by SQL.

If a future group needs reference data that is genuinely not owner content — for example a list
of ISO country codes — it belongs in a migration as a constraint or a lookup table, not here.
This directory exists so the structure matches §73 and so the rule has somewhere to be written
down.
