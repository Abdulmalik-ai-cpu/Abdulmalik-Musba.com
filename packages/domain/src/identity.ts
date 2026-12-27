import type { ExternalProfileKind, LanguageProficiency } from './enums';

/** A stored file, resolved to its storage location. Public URLs are built by the caller. */
export interface MediaReference {
  id: string;
  bucket: string;
  path: string;
  fileName: string;
  mimeType: string;
  altText: string | null;
  caption: string | null;
  width: number | null;
  height: number | null;
}

/**
 * The canonical identity (§8). There is exactly one Person in the platform; see the
 * person_singleton_idx index. No component may inline this data.
 */
export interface Person {
  id: string;
  fullName: string;
  displayName: string | null;
  professionalTitle: string | null;
  shortIntro: string | null;
  contactEmail: string | null;
  locationText: string | null;
  nationalityText: string | null;
  pronouns: string | null;
  profileMedia: MediaReference | null;
  updatedAt: string;
}

export interface PersonLanguage {
  languageCode: string;
  label: string | null;
  proficiency: LanguageProficiency;
  displayOrder: number;
}

export interface ExternalProfile {
  id: string;
  kind: ExternalProfileKind;
  url: string;
  label: string | null;
  handle: string | null;
  isPrimary: boolean;
  displayOrder: number;
}

/** Everything the public website needs to present the owner, assembled from one source. */
export interface CanonicalIdentity {
  person: Person;
  shortBiography: string | null;
  longBiography: string | null;
  languages: PersonLanguage[];
  externalProfiles: ExternalProfile[];
}
