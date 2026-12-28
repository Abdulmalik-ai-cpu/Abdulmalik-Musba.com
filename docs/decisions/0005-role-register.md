# 0005 — Role register (supersedes the Role decision in 0004)

Status: accepted. Sections: §7, §19, §27.

## Context

ADR 0004 decided that a role held by the owner _is_ the `experience` row, and that a separate
register would store the same fact twice. The owner asked for the register before Group C, which
is the point where experience records first get written — the cheapest moment to change the
shape, and the moment the two conditions named in 0004 came up: one title shared by several
contracts, and roles that need their own description, media and links.

## Decisions

### A role is a position; a stint is a contract

`role` holds the position — title, an optional home organization, a description, the full §7
field set (`start_date`, `end_date`, `is_current`, `status`, `display_order`, `visibility`,
`is_featured`, `evidence_url`) and the three record-lifecycle checks. `experience` keeps the
contract: employer, employment type, what was done, its own dates.

A position can outlive one contract. "Lecturer in Computer Science" is one role; the 2018–2019
and 2021–2022 appointments are two stints that both link it, so the title is written once and the
history stays in the stints.

### One title source, enforced

`experience` gained `role_id` (references `role`, `on delete restrict`) and lost the `not null`
on `role_title`. A check constraint requires exactly one of the two: a stint either links a
registered role or writes its own title, never both and never neither. Reads resolve the display
title with `coalesce(role.title, experience.role_title)`, so there is a single answer by
construction rather than by precedence logic in each query.

The consequence is deliberate: renaming a role renames it everywhere it is used, history
included. A title that must never change is a stint that writes its own.

### One live role per title and organization

A unique index on `lower(btrim(title))` together with the organization (a nil uuid when there is
none) keeps the register honest among live rows: the same position at the same organization is
one row, and a soft-deleted role can be replaced by a new one.

### Roles take part in the relationship graph

`media_link` and `external_link` gained `role_id`, and their single-owner guard now counts it, so
a role can carry a photo, a certificate or a link the way every other content record can.

### Public reads

`listPublicRoles` filters `visibility = 'PUBLIC'`, `deleted_at is null`, and joins the
organization through a left join so a role survives its organization being soft-deleted. Group C
gives the register its CRUD forms alongside the other entities; Group D decides where the public
site shows it.

## Consequences

- Group C must build the role form, and the experience form must offer "registered role or free
  title" instead of a single text field.
- Deleting a role that still has stints is refused by the foreign key; deleting a stint never
  deletes the role.
- ADR 0004's Role section is superseded by this record. The rest of 0004 — identity, the §7 field
  set, the relationship graph, visibility filtering, no fixtures — stands unchanged.
