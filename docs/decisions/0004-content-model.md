# 0004 — Content model: identity, time-aware entities and relationships

Status: accepted. Sections: §7, §8, §19, §27.

## Context

The owner's life is not static. A degree ends, an employer changes, a project finishes, research
interests move. Modelling any of that as "current" columns on one row would freeze the platform
in the year it was built.

## Decisions

### Identity is one row with versioned biographies

`person` is a singleton (a unique constraint refuses a second row). Biographies are rows in
`person_biography`, one current version per kind, older versions kept for history; languages live
in `person_language`; profiles in `external_profile` with their own visibility. Every surface
reads identity through `getCanonicalIdentity()`; no component hardcodes the owner's name. §8's
"where intentionally published" is a column, not a policy: `location_text`, `nationality_text`
and `contact_email` are empty until the owner fills them.

### Every time-aware entity carries the §7 field set

`education`, `experience`, `research_project`, `project`, `publication`, `skill`, `achievement`,
`article` and `timeline_entry` carry `start_date`, `end_date`, `is_current`, `status`,
`display_order`, `visibility`, `is_featured`, `evidence_url`, an optional organization, media
links and external links.

Three checks hold the shape: `*_period_valid` (`end_date >= start_date`), `*_current_open` (a
current row has no end date) and `*_status_current_consistent` (`is_current` agrees with the
`ONGOING` status). **Articles carry two of the three.** Their `status` is the publishing
lifecycle (`DRAFT` … `ARCHIVED`), not the record lifecycle, so there is no status/`is_current`
agreement to enforce; `article` has `article_period_valid` and `article_current_open` only, plus
the rule that a scheduled or published article must have a publish moment.

*Superseded by [0006](./0006-cms-and-publishing.md): the publishing lifecycle now lives in
`publish_state` on every publishable table, and `article` simply has no record lifecycle.*

### Role is the experience row, not a register — superseded by [0005](./0005-role-register.md)

§7 lists Role among the time-aware entities; §27 allows domain judgment. A role held by the owner
is `experience`: organization, `role_title`, dates, status, visibility, evidence. A separate
`role` table would store the same fact twice and force a join for every listing. It earns its
place only if one role must be shared by several experience rows — two concurrent appointments
with the same title at one organization — or if a role needs its own description and links
independent of the holder. Neither is true for a single-owner portfolio, so the register is not
built. Revisit on those two conditions, not before.

### Relationships are explicit join tables

`project_research`, `project_publication`, `experience_project`, `project_skill`,
`publication_research`, `achievement_project` and `research_project_area` are join tables with
foreign keys and uniqueness on the pair. `media_link` and `external_link` are polymorphic with a
guard: a check constraint requires each row to belong to exactly one owner record, and a unique
index stops the same media appearing twice on one owner. Talk→Publication cannot exist yet
because Talks are disabled by D4.

### Visibility is applied in SQL, never after loading

There is no "publish" flag applied after loading. Every public repository filters visibility,
soft deletion and publication time in SQL. A draft cannot be rendered by mistake, and there is no
path that loads a private row and hides it later.

### The repository ships no content

The owner's identity is not committed as fixtures. Without a `person` row, the homepage states
that nothing is published yet; without a database, health returns 503 and the page states the
content source is not connected. No placeholder biography or sample project is shipped, and
`database/seeds` stays empty by design.

## Consequences

- Deferred by decision, not forgotten: `Certification`, `Talk`, `Service` and `Event` wait for
  D4 to be lifted; `Page`, `PageSection`, `NavigationItem` and `SiteSetting` belong to Group C;
  `SEORecord` to Group E; `ContactSubmission` to Group F. An award is an `achievement` row with
  kind `AWARD`, as D4 states.
- Adding an entity means a migration, a value domain, a Zod schema, a repository function and
  tests.
