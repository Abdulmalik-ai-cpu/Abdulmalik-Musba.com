import type { SqlExecutor } from '../sql';
import { recordAudit, listAuditEntries, type AuditAction } from '../repositories/audit';
import { countContactMessages, countUnreadNotifications } from '../repositories/contact';
import {
  ContentError,
  contentStateCounts,
  systemActor,
  type ContentActor,
} from './content-service';
import { contentEntities, publishableEntityKeys } from './content-config';

/**
 * Portal reads and writes that are not plain content rows: site settings, section flags,
 * navigation menus, the profile, and the dashboard figures (§22, §32, §66, §107-§110).
 */

/* --------------------------------------------------------------------- site settings (§22) */

export interface SiteSetting {
  siteName: string | null;
  tagline: string | null;
  description: string | null;
  contactEmail: string | null;
  logoMediaId: string | null;
  faviconMediaId: string | null;
  shareMediaId: string | null;
  copyrightText: string | null;
  footerNote: string | null;
  robotsPolicy: 'INDEX' | 'NOINDEX';
  maintenanceMode: boolean;
  maintenanceMessage: string | null;
  themeAccent: string | null;
  updatedAt: string;
}

interface SiteSettingRow extends Omit<SiteSetting, 'updatedAt'> {
  updatedAt: Date;
}

const SETTINGS_COLUMNS: Record<keyof Omit<SiteSetting, 'updatedAt'>, string> = {
  siteName: 'site_name',
  tagline: 'tagline',
  description: 'description',
  contactEmail: 'contact_email',
  logoMediaId: 'logo_media_id',
  faviconMediaId: 'favicon_media_id',
  shareMediaId: 'share_media_id',
  copyrightText: 'copyright_text',
  footerNote: 'footer_note',
  robotsPolicy: 'robots_policy',
  maintenanceMode: 'maintenance_mode',
  maintenanceMessage: 'maintenance_message',
  themeAccent: 'theme_accent',
};

export async function getSiteSetting(db: SqlExecutor): Promise<SiteSetting> {
  const result = await db.query<SiteSettingRow>(
    `select site_name as "siteName", tagline, description, contact_email as "contactEmail",
            logo_media_id as "logoMediaId", favicon_media_id as "faviconMediaId",
            share_media_id as "shareMediaId", copyright_text as "copyrightText",
            footer_note as "footerNote", robots_policy::text as "robotsPolicy",
            maintenance_mode as "maintenanceMode", maintenance_message as "maintenanceMessage",
            theme_accent as "themeAccent", updated_at as "updatedAt"
       from site_setting where id`,
  );
  const row = result.rows[0];
  if (!row) throw new ContentError('not_found', 'Site settings are missing', 500);
  return { ...row, updatedAt: row.updatedAt.toISOString() };
}

/** Settings are configuration, not content: the audit stores which fields hold a value (§38, §120). */
function shape(setting: SiteSetting): Record<string, unknown> {
  return Object.fromEntries(
    Object.keys(SETTINGS_COLUMNS).map((key) => [key, setting[key as keyof SiteSetting] !== null]),
  );
}

export async function updateSiteSetting(
  db: SqlExecutor,
  input: Record<string, unknown>,
  actor: ContentActor,
): Promise<SiteSetting> {
  const assignments: string[] = [];
  const values: unknown[] = [];

  for (const [key, column] of Object.entries(SETTINGS_COLUMNS)) {
    if (!(key in input)) continue;
    assignments.push(`${column} = $${assignments.length + 1}`);
    values.push(input[key]);
  }

  if (assignments.length === 0) throw new ContentError('invalid_input', 'Nothing to save', 400);

  const previous = await getSiteSetting(db);
  await db.query(`update site_setting set ${assignments.join(', ')} where id`, values);
  const saved = await getSiteSetting(db);

  await recordAudit(db, {
    action: 'SETTINGS_UPDATED',
    actorUserId: actor.userId,
    actorEmail: actor.email,
    entityType: 'site_setting',
    metadata: { fields: Object.keys(input) },
    previousState: shape(previous),
    resultingState: shape(saved),
    ipHash: actor.ipHash ?? null,
    userAgent: actor.userAgent ?? null,
  });

  return saved;
}

/* ------------------------------------------------------------------- section flags (§107) */

export interface SectionSetting {
  section: string;
  isEnabled: boolean;
  displayOrder: number;
}

export async function getSectionSettings(db: SqlExecutor): Promise<SectionSetting[]> {
  const result = await db.query<SectionSetting>(
    `select section::text as section, is_enabled as "isEnabled", display_order as "displayOrder"
       from section_setting order by display_order, section`,
  );
  return result.rows;
}

export async function updateSectionSettings(
  db: SqlExecutor,
  input: SectionSetting[],
  actor: ContentActor,
): Promise<SectionSetting[]> {
  for (const item of input) {
    await db.query(
      `insert into section_setting (section, is_enabled, display_order)
       values ($1::site_section, $2, $3)
       on conflict (section) do update
         set is_enabled = excluded.is_enabled,
             display_order = excluded.display_order,
             updated_at = now()`,
      [item.section, item.isEnabled, item.displayOrder],
    );
  }

  const saved = await getSectionSettings(db);
  await recordAudit(db, {
    action: 'SECTION_SETTINGS_UPDATED',
    actorUserId: actor.userId,
    actorEmail: actor.email,
    entityType: 'section_setting',
    metadata: { sections: saved.map((item) => [item.section, item.isEnabled]) },
    ipHash: actor.ipHash ?? null,
    userAgent: actor.userAgent ?? null,
  });
  return saved;
}

/* ---------------------------------------------------------------------- navigation (§109) */

export interface PublicNavigationItem {
  id: string;
  label: string;
  destination: string;
  isExternal: boolean;
  opensInNewTab: boolean;
}

export interface PublicNavigation {
  primary: PublicNavigationItem[];
  footerQuick: PublicNavigationItem[];
  footerLegal: PublicNavigationItem[];
  footerContact: PublicNavigationItem[];
  footerSocial: PublicNavigationItem[];
}

const MENU_KEYS = {
  PRIMARY: 'primary',
  FOOTER_QUICK: 'footerQuick',
  FOOTER_LEGAL: 'footerLegal',
  FOOTER_CONTACT: 'footerContact',
  FOOTER_SOCIAL: 'footerSocial',
} as const;

export async function getPublicNavigation(db: SqlExecutor): Promise<PublicNavigation> {
  const result = await db.query<{
    id: string;
    menu: keyof typeof MENU_KEYS;
    label: string;
    destination: string;
    isExternal: boolean;
    opensInNewTab: boolean;
  }>(
    `select id, menu::text as menu, label, destination, is_external as "isExternal",
            opens_in_new_tab as "opensInNewTab"
       from navigation_item
      where deleted_at is null and is_visible
      order by display_order, label`,
  );

  const navigation: PublicNavigation = {
    primary: [],
    footerQuick: [],
    footerLegal: [],
    footerContact: [],
    footerSocial: [],
  };

  for (const row of result.rows) {
    const key = MENU_KEYS[row.menu];
    if (!key) continue;
    navigation[key].push({
      id: row.id,
      label: row.label,
      destination: row.destination,
      isExternal: row.isExternal,
      opensInNewTab: row.opensInNewTab,
    });
  }

  return navigation;
}

/* ------------------------------------------------------------------ public pages (§21, §108) */

export interface PublicPageSection {
  id: string;
  kind: string;
  heading: string | null;
  bodyMd: string | null;
  ctaLabel: string | null;
  ctaDestination: string | null;
  limitCount: number | null;
  displayOrder: number;
}

export interface PublicPage {
  id: string;
  kind: string;
  title: string;
  slug: string;
  summary: string | null;
  heroHeading: string | null;
  heroSubheading: string | null;
  heroCtaLabel: string | null;
  heroCtaDestination: string | null;
  sections: PublicPageSection[];
}

const PUBLISHED_PAGE = `(publish_state = 'PUBLISHED' or (publish_state = 'SCHEDULED' and scheduled_for <= now()))`;

async function loadPage(db: SqlExecutor, where: string, value: string): Promise<PublicPage | null> {
  const result = await db.query<Omit<PublicPage, 'sections'>>(
    `select id, kind::text as kind, title, slug, summary, hero_heading as "heroHeading",
            hero_subheading as "heroSubheading", hero_cta_label as "heroCtaLabel",
            hero_cta_destination as "heroCtaDestination"
       from page
      where deleted_at is null and ${PUBLISHED_PAGE} and ${where} = $1
      order by display_order, created_at
      limit 1`,
    [value],
  );

  const page = result.rows[0];
  if (!page) return null;

  const sections = await db.query<PublicPageSection>(
    `select id, kind::text as kind, heading, body_md as "bodyMd", cta_label as "ctaLabel",
            cta_destination as "ctaDestination", limit_count as "limitCount",
            display_order as "displayOrder"
       from page_section
      where page_id = $1 and is_visible
      order by display_order, created_at`,
    [page.id],
  );

  return { ...page, sections: sections.rows };
}

export function getPublicPageByKind(
  db: SqlExecutor,
  kind: 'HOME' | 'ABOUT',
): Promise<PublicPage | null> {
  return loadPage(db, 'kind::text', kind);
}

export function getPublicPageBySlug(db: SqlExecutor, slug: string): Promise<PublicPage | null> {
  return loadPage(db, 'slug', slug);
}

/* ------------------------------------------------------------------- profile (§8, §88) */

export interface AdminBiography {
  id: string;
  kind: 'SHORT' | 'LONG';
  contentMd: string;
  version: number;
  isCurrent: boolean;
  changeSummary: string | null;
  createdAt: string;
}

export interface AdminProfile {
  person: {
    id: string;
    fullName: string;
    displayName: string | null;
    professionalTitle: string | null;
    shortIntro: string | null;
    profileMediaId: string | null;
    locationText: string | null;
    nationalityText: string | null;
    pronouns: string | null;
    contactEmail: string | null;
    updatedAt: string;
  } | null;
  biographies: AdminBiography[];
  languages: { id: string; languageCode: string; label: string | null; proficiency: string }[];
  profiles: {
    id: string;
    kind: string;
    url: string;
    label: string | null;
    visibility: string;
    isPrimary: boolean;
  }[];
}

export async function getAdminProfile(db: SqlExecutor): Promise<AdminProfile> {
  type PersonRecord = Omit<NonNullable<AdminProfile['person']>, 'updatedAt'> & { updatedAt: Date };
  const person = await db.query<PersonRecord>(
    `select id, full_name as "fullName", display_name as "displayName",
            professional_title as "professionalTitle", short_intro as "shortIntro",
            profile_media_id as "profileMediaId", location_text as "locationText",
            nationality_text as "nationalityText", pronouns, contact_email as "contactEmail",
            updated_at as "updatedAt"
       from person limit 1`,
  );

  const record = person.rows[0];
  if (!record) return { person: null, biographies: [], languages: [], profiles: [] };

  const [biographies, languages, profiles] = await Promise.all([
    db.query<AdminBiography>(
      `select id, kind::text as kind, content_md as "contentMd", version,
              is_current as "isCurrent", change_summary as "changeSummary",
              created_at as "createdAt"
         from person_biography where person_id = $1
        order by kind, version desc`,
      [record.id],
    ),
    db.query<AdminProfile['languages'][number]>(
      `select id, language_code as "languageCode", label, proficiency::text as proficiency
         from person_language where person_id = $1 order by display_order, language_code`,
      [record.id],
    ),
    db.query<AdminProfile['profiles'][number]>(
      `select id, kind::text as kind, url, label, visibility::text as visibility,
              is_primary as "isPrimary"
         from external_profile where person_id = $1 order by display_order, kind`,
      [record.id],
    ),
  ]);

  return {
    person: { ...record, updatedAt: record.updatedAt.toISOString() },
    biographies: biographies.rows.map((row) => ({
      ...row,
      createdAt: new Date(row.createdAt).toISOString(),
    })),
    languages: languages.rows,
    profiles: profiles.rows,
  };
}

const PERSON_COLUMNS: Record<string, string> = {
  fullName: 'full_name',
  displayName: 'display_name',
  professionalTitle: 'professional_title',
  shortIntro: 'short_intro',
  profileMediaId: 'profile_media_id',
  locationText: 'location_text',
  nationalityText: 'nationality_text',
  pronouns: 'pronouns',
  contactEmail: 'contact_email',
};

export async function savePerson(
  db: SqlExecutor,
  input: Record<string, unknown>,
  actor: ContentActor,
): Promise<AdminProfile['person']> {
  const keys = Object.keys(PERSON_COLUMNS).filter((key) => key in input);
  if (keys.length === 0) throw new ContentError('invalid_input', 'Nothing to save', 400);

  const existing = await db.query<{ id: string }>('select id from person limit 1');

  if (!existing.rows[0]) {
    if (!input.fullName) {
      throw new ContentError('invalid_input', 'The name is required to create the identity', 400);
    }
    const columns = keys.map((key) => PERSON_COLUMNS[key]);
    await db.query(
      `insert into person (${columns.join(', ')})
       values (${columns.map((_, index) => `$${index + 1}`).join(', ')})`,
      keys.map((key) => input[key]),
    );
  } else {
    const assignments = keys.map((key, index) => `${PERSON_COLUMNS[key]} = $${index + 1}`);
    await db.query(`update person set ${assignments.join(', ')} where id = $${keys.length + 1}`, [
      ...keys.map((key) => input[key]),
      existing.rows[0].id,
    ]);
  }

  await recordAudit(db, {
    action: 'PROFILE_UPDATED',
    actorUserId: actor.userId,
    actorEmail: actor.email,
    entityType: 'person',
    metadata: { fields: keys },
    ipHash: actor.ipHash ?? null,
    userAgent: actor.userAgent ?? null,
  });

  const profile = await getAdminProfile(db);
  return profile.person;
}

/**
 * A biography edit creates a new version and keeps the previous ones (§88). Nothing is
 * overwritten, so an earlier professional title or introduction is recoverable.
 */
export async function saveBiography(
  db: SqlExecutor,
  input: { kind: 'SHORT' | 'LONG'; contentMd: string; changeSummary: string | null },
  actor: ContentActor,
): Promise<AdminBiography> {
  const person = await db.query<{ id: string }>('select id from person limit 1');
  const personId = person.rows[0]?.id;
  if (!personId) {
    throw new ContentError('invalid_state', 'Create the profile before writing a biography', 409);
  }

  const next = await db.query<{ version: number }>(
    `select coalesce(max(version), 0) + 1 as version
       from person_biography where person_id = $1 and kind = $2::biography_kind`,
    [personId, input.kind],
  );
  const version = next.rows[0]?.version ?? 1;

  await db.query(
    `update person_biography set is_current = false
      where person_id = $1 and kind = $2::biography_kind and is_current`,
    [personId, input.kind],
  );

  const inserted = await db.query<{
    id: string;
    kind: 'SHORT' | 'LONG';
    contentMd: string;
    version: number;
    isCurrent: boolean;
    changeSummary: string | null;
    createdAt: Date;
  }>(
    `insert into person_biography (person_id, kind, content_md, version, is_current, change_summary)
     values ($1, $2::biography_kind, $3, $4, true, $5)
     returning id, kind::text as kind, content_md as "contentMd", version,
               is_current as "isCurrent", change_summary as "changeSummary",
               created_at as "createdAt"`,
    [personId, input.kind, input.contentMd, version, input.changeSummary],
  );

  const row = inserted.rows[0];
  if (!row) throw new ContentError('invalid_input', 'The biography was not saved', 500);

  await recordAudit(db, {
    action: 'BIOGRAPHY_UPDATED',
    actorUserId: actor.userId,
    actorEmail: actor.email,
    entityType: 'person_biography',
    entityId: row.id,
    metadata: { kind: input.kind, version },
    ipHash: actor.ipHash ?? null,
    userAgent: actor.userAgent ?? null,
  });

  return { ...row, createdAt: row.createdAt.toISOString() };
}

export async function addLanguage(
  db: SqlExecutor,
  input: { languageCode: string; label: string | null; proficiency: string },
  actor: ContentActor,
): Promise<void> {
  const person = await db.query<{ id: string }>('select id from person limit 1');
  const personId = person.rows[0]?.id;
  if (!personId) throw new ContentError('invalid_state', 'Create the profile first', 409);

  await db.query(
    `insert into person_language (person_id, language_code, label, proficiency)
     values ($1, $2, $3, $4::language_proficiency)`,
    [personId, input.languageCode, input.label, input.proficiency],
  );
  await auditSimple(db, 'PROFILE_UPDATED', 'person_language', actor, {
    language: input.languageCode,
  });
}

export async function removeLanguage(
  db: SqlExecutor,
  id: string,
  actor: ContentActor,
): Promise<void> {
  const result = await db.query('delete from person_language where id = $1 returning id', [id]);
  if (!result.rows[0]) throw new ContentError('not_found', 'That language does not exist', 404);
  await auditSimple(db, 'PROFILE_UPDATED', 'person_language', actor, { removed: true });
}

export async function addExternalProfile(
  db: SqlExecutor,
  input: {
    kind: string;
    url: string;
    label: string | null;
    isPrimary: boolean;
    visibility: string;
  },
  actor: ContentActor,
): Promise<void> {
  const person = await db.query<{ id: string }>('select id from person limit 1');
  const personId = person.rows[0]?.id;
  if (!personId) throw new ContentError('invalid_state', 'Create the profile first', 409);

  await db.query(
    `insert into external_profile (person_id, kind, url, label, is_primary, visibility)
     values ($1, $2::external_profile_kind, $3, $4, $5, $6::visibility)`,
    [personId, input.kind, input.url, input.label, input.isPrimary, input.visibility],
  );
  await auditSimple(db, 'PROFILE_UPDATED', 'external_profile', actor, { kind: input.kind });
}

export async function removeExternalProfile(
  db: SqlExecutor,
  id: string,
  actor: ContentActor,
): Promise<void> {
  const result = await db.query('delete from external_profile where id = $1 returning id', [id]);
  if (!result.rows[0]) throw new ContentError('not_found', 'That profile does not exist', 404);
  await auditSimple(db, 'PROFILE_UPDATED', 'external_profile', actor, { removed: true });
}

async function auditSimple(
  db: SqlExecutor,
  action: AuditAction,
  entityType: string,
  actor: ContentActor,
  metadata: Record<string, unknown>,
): Promise<void> {
  await recordAudit(db, {
    action,
    actorUserId: actor.userId,
    actorEmail: actor.email,
    entityType,
    metadata,
    ipHash: actor.ipHash ?? null,
    userAgent: actor.userAgent ?? null,
  });
}

/* ------------------------------------------------------------------ dashboard (§32, §66) */

export interface DashboardFigures {
  counts: Record<string, Record<string, number>>;
  totals: {
    published: number;
    drafts: number;
    inReview: number;
    scheduled: number;
    archived: number;
    media: number;
    documents: number;
    pages: number;
    identityConfigured: boolean;
    contacts: number;
    newContacts: number;
    unreadNotifications: number;
  };
  scheduled: { entity: string; id: string; title: string; scheduledFor: string }[];
  recentActivity: { id: string; action: string; entityType: string | null; createdAt: string }[];
  sections: SectionSetting[];
}

const TITLE_EXPRESSION: Record<string, string> = {
  education: 'degree_name',
  experience: "coalesce(role_title, 'Experience')",
  role: 'title',
  research_project: 'title',
  project: 'title',
  publication: 'title',
  skill: 'name',
  achievement: 'title',
  article: 'title',
  timeline_entry: 'title',
};

async function scheduledContent(db: SqlExecutor): Promise<DashboardFigures['scheduled']> {
  const rows: DashboardFigures['scheduled'] = [];

  for (const entity of publishableEntityKeys) {
    const config = contentEntities[entity];
    const title = TITLE_EXPRESSION[entity] ?? 'title';
    const result = await db.query<{ id: string; title: string; scheduledFor: Date }>(
      `select id, ${title} as title, scheduled_for as "scheduledFor"
         from ${config.table}
        where publish_state = 'SCHEDULED' and deleted_at is null
        order by scheduled_for limit 20`,
    );
    for (const row of result.rows) {
      rows.push({
        entity,
        id: row.id,
        title: row.title,
        scheduledFor: row.scheduledFor.toISOString(),
      });
    }
  }

  return rows.sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor));
}

export async function getDashboardFigures(db: SqlExecutor): Promise<DashboardFigures> {
  const counts = await contentStateCounts(db);
  const totals = { published: 0, drafts: 0, inReview: 0, scheduled: 0, archived: 0 };

  for (const states of Object.values(counts)) {
    totals.published += states.PUBLISHED ?? 0;
    totals.drafts += states.DRAFT ?? 0;
    totals.inReview += states.IN_REVIEW ?? 0;
    totals.scheduled += states.SCHEDULED ?? 0;
    totals.archived += states.ARCHIVED ?? 0;
  }

  const [media, documents, pages, identity, contacts, unreadNotifications, scheduledRows, activity, sections] =
    await Promise.all([
      db.query<{ count: number }>(
        'select count(*)::int as count from media_asset where deleted_at is null',
      ),
      db.query<{ count: number }>(
        'select count(*)::int as count from document where deleted_at is null',
      ),
      db.query<{ count: number }>('select count(*)::int as count from page where deleted_at is null'),
      db.query<{ count: number }>('select count(*)::int as count from person'),
      countContactMessages(db),
      countUnreadNotifications(db),
      scheduledContent(db),
      listAuditEntries(db, { limit: 8 }),
      getSectionSettings(db),
    ]);

  return {
    counts,
    totals: {
      ...totals,
      media: media.rows[0]?.count ?? 0,
      documents: documents.rows[0]?.count ?? 0,
      pages: pages.rows[0]?.count ?? 0,
      identityConfigured: (identity.rows[0]?.count ?? 0) > 0,
      contacts: contacts.total,
      newContacts: contacts.new,
      unreadNotifications,
    },
    scheduled: scheduledRows,
    recentActivity: activity.map((entry) => ({
      id: String(entry.id),
      action: entry.action,
      entityType: entry.entityType,
      createdAt: entry.createdAt.toISOString(),
    })),
    sections,
  };
}

export { systemActor };
