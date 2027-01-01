# Decision records

One file per decision worth remembering twenty years from now. Each opens with a status line,
states the decision under a heading, and records what it costs.

| #    | Title                                                                                                            | Covers                                                 | Written         |
| ---- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | --------------- |
| 0001 | [Stack and repository shape](./0001-foundation-choices.md)                                                       | §55, §59, §60, §73, §74, §93, §94, §105                | Group A         |
| 0002 | [Authentication and sessions](./0002-authentication-and-sessions.md)                                             | §34, §35, §36, §52, §112, §114                         | Group B         |
| 0003 | [Database, migrations and typed boundaries](./0003-database-and-migrations.md)                                   | §28, §103, §104, §119                                  | Group A         |
| 0004 | [Content model: identity, time-aware entities and relationships](./0004-content-model.md)                        | §7, §8, §19, §27                                       | Group A         |
| 0005 | [Role register](./0005-role-register.md) — supersedes the Role section of 0004                                   | §7, §19, §27                                           | Between B and C |
| 0006 | [CMS module, publishing lifecycle and revisions](./0006-cms-and-publishing.md)                                   | §6, §12–§16, §32–§33, §66, §76–§77, §84–§88, §107–§110 | Group C         |
| 0007 | [Public website rendering, content reads and empty states](./0007-public-rendering.md)                           | §9, §20–§26, §109, §130                                | Group D         |
| 0008 | [Search, taxonomy, SEO and permanent URLs](./0008-search-taxonomy-and-urls.md)                                   | §17, §18, §26, §50, §51, §89, §90                      | Group E         |
| 0009 | [Contact, notifications, analytics and integrations](./0009-contact-notifications-analytics-and-integrations.md) | §30–§31, §40–§44, §56, §96–§99, §111                   | Group F         |
| 0010 | [Infrastructure, deployment and operations](./0010-infrastructure-and-operations.md)                             | §45, §46, §54, §61–§63, §67–§70, §83, §102, §115–§122  | Group G         |
| 0011 | [Testing and production audit](./0011-testing-and-production-audit.md)                                           | §64, §65, §71, §72, §78, §132, §133                    | Group H         |
| 0012 | [Vercel single container service](./0012-vercel-single-container-service.md)                                     | §61, §62, §63, §115                                    | Deployment      |
| 0013 | [Supabase Auth for administrator passwords](./0013-supabase-auth.md)                                             | §34, §36, §114                                         | Authentication  |

Group A's acceptance asked for ADRs covering the stack, the database and the content model: 0001,
0003 and 0004 respectively. Group B added 0002; Group C added 0006; Group D added 0007; Group E
added 0008; Group F added 0009; Group G added 0010; Group H added 0011. The Vercel deployment
shape added 0012; the Supabase Auth administrator bootstrap added 0013.

A decision is superseded by writing a new record and marking the old one; records are never
rewritten to say what they should have said at the time.
