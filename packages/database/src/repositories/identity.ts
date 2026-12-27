import type {
  CanonicalIdentity,
  ExternalProfile,
  ExternalProfileKind,
  LanguageProficiency,
  Person,
} from '@portfolio/domain';
import type { QueryResultRow } from 'pg';
import type { SqlExecutor } from '../sql';

interface PersonRow extends QueryResultRow {
  id: string;
  fullName: string;
  displayName: string | null;
  professionalTitle: string | null;
  shortIntro: string | null;
  contactEmail: string | null;
  locationText: string | null;
  nationalityText: string | null;
  pronouns: string | null;
  updatedAt: Date;
  mediaId: string | null;
  mediaBucket: string | null;
  mediaPath: string | null;
  mediaFileName: string | null;
  mediaMimeType: string | null;
  mediaAltText: string | null;
  mediaCaption: string | null;
  mediaWidth: number | null;
  mediaHeight: number | null;
}

const personQuery = `
  select
    p.id,
    p.full_name as "fullName",
    p.display_name as "displayName",
    p.professional_title as "professionalTitle",
    p.short_intro as "shortIntro",
    p.contact_email as "contactEmail",
    p.location_text as "locationText",
    p.nationality_text as "nationalityText",
    p.pronouns,
    p.updated_at as "updatedAt",
    m.id as "mediaId",
    m.storage_bucket as "mediaBucket",
    m.storage_path as "mediaPath",
    m.file_name as "mediaFileName",
    m.mime_type as "mediaMimeType",
    m.alt_text as "mediaAltText",
    m.caption as "mediaCaption",
    m.width as "mediaWidth",
    m.height as "mediaHeight"
  from person p
  left join media_asset m
    on m.id = p.profile_media_id
   and m.visibility = 'PUBLIC'
   and m.deleted_at is null
  limit 1
`;

/**
 * Reads the single canonical identity (§8). Returns null while the owner has not supplied
 * their details: the website then shows an honest empty state, never invented data (§80).
 */
export async function getCanonicalIdentity(db: SqlExecutor): Promise<CanonicalIdentity | null> {
  const personResult = await db.query<PersonRow>(personQuery);
  const row = personResult.rows[0];
  if (!row) return null;

  const person: Person = {
    id: row.id,
    fullName: row.fullName,
    displayName: row.displayName,
    professionalTitle: row.professionalTitle,
    shortIntro: row.shortIntro,
    contactEmail: row.contactEmail,
    locationText: row.locationText,
    nationalityText: row.nationalityText,
    pronouns: row.pronouns,
    updatedAt: row.updatedAt.toISOString(),
    profileMedia:
      row.mediaId && row.mediaBucket && row.mediaPath && row.mediaFileName && row.mediaMimeType
        ? {
            id: row.mediaId,
            bucket: row.mediaBucket,
            path: row.mediaPath,
            fileName: row.mediaFileName,
            mimeType: row.mediaMimeType,
            altText: row.mediaAltText,
            caption: row.mediaCaption,
            width: row.mediaWidth,
            height: row.mediaHeight,
          }
        : null,
  };

  const [biographies, languages, profiles] = await Promise.all([
    db.query<{ kind: 'SHORT' | 'LONG'; contentMd: string }>(
      `select kind, content_md as "contentMd"
         from person_biography
        where person_id = $1 and is_current
        order by kind`,
      [person.id],
    ),
    db.query<{
      languageCode: string;
      label: string | null;
      proficiency: LanguageProficiency;
      displayOrder: number;
    }>(
      `select language_code as "languageCode", label, proficiency, display_order as "displayOrder"
         from person_language
        where person_id = $1
        order by display_order asc, language_code asc`,
      [person.id],
    ),
    db.query<{
      id: string;
      kind: ExternalProfileKind;
      url: string;
      label: string | null;
      handle: string | null;
      isPrimary: boolean;
      displayOrder: number;
    }>(
      `select id, kind, url, label, handle, is_primary as "isPrimary", display_order as "displayOrder"
         from external_profile
        where person_id = $1 and visibility = 'PUBLIC'
        order by display_order asc, kind asc`,
      [person.id],
    ),
  ]);

  const externalProfiles: ExternalProfile[] = profiles.rows.map((profile) => ({
    id: profile.id,
    kind: profile.kind,
    url: profile.url,
    label: profile.label,
    handle: profile.handle,
    isPrimary: profile.isPrimary,
    displayOrder: profile.displayOrder,
  }));

  return {
    person,
    shortBiography: biographies.rows.find((entry) => entry.kind === 'SHORT')?.contentMd ?? null,
    longBiography: biographies.rows.find((entry) => entry.kind === 'LONG')?.contentMd ?? null,
    languages: languages.rows,
    externalProfiles,
  };
}
