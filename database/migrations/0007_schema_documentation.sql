-- 0007_schema_documentation: in-database documentation for the foundation schema (§71, §28).
-- The same contract is described in docs/architecture/03-data-model.md.

comment on type visibility is
  'Public/private boundary of a record (§52). PUBLIC is published, UNLISTED is reachable but not listed, PRIVATE and ADMIN_ONLY never reach the public website.';
comment on type record_status is
  'Lifecycle of a time-aware record (§7). ONGOING is equivalent to is_current = true.';
comment on type article_status is
  'Publishing lifecycle of an article (§13): DRAFT, IN_REVIEW, SCHEDULED, PUBLISHED, UNPUBLISHED, ARCHIVED.';

comment on table person is
  'Canonical personal identity (§8). Exactly one row is allowed; every surface reads identity from here.';
comment on table person_biography is
  'Versioned short/long biography (§8, §88). Exactly one current version per kind.';
comment on table external_profile is
  'Professional identities and personal domains: ORCID, Google Scholar, GitHub, LinkedIn, websites (§8, §39).';
comment on table organization is
  'Canonical organization register referenced by education, experience, projects and achievements (§19).';
comment on table media_asset is
  'Centralized media library entry (§15). Files live in storage; this table holds metadata and visibility.';
comment on table document is
  'Document register entry with its own visibility (§16). Public, private or admin-only.';
comment on table education is
  'Structured education records (§7, §9). Time-aware and versionable through revisions.';
comment on table experience is
  'Structured professional experience records (§7, §9). Time-aware.';
comment on table research_project is
  'Structured research projects with research question, methodology and outcome (§7, §9).';
comment on table project is
  'First-class project entity (§7, §9). Related research, publications, skills and achievements are linked.';
comment on table publication is
  'Scholarly output; start_date is the publication date (§7, §9, §39).';
comment on table skill is
  'Structured skill with category, proficiency and period of use; no fabricated percentages (§7, §9).';
comment on table achievement is
  'Achievements and awards. Awards are carried here at launch (D4).';
comment on table article is
  'Long-form writing with a real publishing lifecycle (§9, §13). status is article_status.';
comment on table timeline_entry is
  'Stand-alone timeline milestone; the rest of the timeline is derived from structured records (§10).';
comment on table external_link is
  'External reference attached to exactly one owner record via an exclusive arc (§39).';
comment on table media_link is
  'Media attached to exactly one owner record with a role: COVER, GALLERY, ATTACHMENT, ICON.';

comment on column education.start_date is '§7 contract: start of the period.';
comment on column education.end_date is '§7 contract: end of the period; null while open.';
comment on column education.is_current is '§7 contract: true when the record is current; equivalent to status = ONGOING.';
comment on column education.display_order is '§7 contract: manual ordering inside a section.';
comment on column education.visibility is '§7 contract: public boundary of the record.';
comment on column education.is_featured is '§7 contract: featured on the public website.';
comment on column education.evidence_url is '§7 contract: externally verifiable evidence (§39).';
