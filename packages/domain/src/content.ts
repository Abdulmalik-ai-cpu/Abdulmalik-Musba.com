import type {
  AchievementKind,
  RedirectKind,
  TaxonomyKind,
  DocumentKind,
  EducationLevel,
  NavigationMenu,
  PageKind,
  PageSectionKind,
  PublishState,
  RevisionAction,
  RobotsPolicy,
  SiteSection,
  Visibility,
  EmploymentType,
  MediaKind,
  MediaRole,
  OrganizationKind,
  PublicationType,
  SkillProficiency,
} from './enums';
import type { TimeAwareFields } from './time';

export interface Identified {
  id: string;
}

export interface Timestamped {
  createdAt: string;
  updatedAt: string;
}

export interface Organization extends Identified, Timestamped {
  name: string;
  slug: string;
  kind: OrganizationKind;
  url: string | null;
  description: string | null;
  locationText: string | null;
}

export interface ResearchArea extends Identified {
  name: string;
  slug: string;
  description: string | null;
  displayOrder: number;
}

export interface SkillCategory extends Identified {
  name: string;
  slug: string;
  description: string | null;
  displayOrder: number;
}

export interface Education extends Identified, TimeAwareFields, Timestamped {
  institution: Pick<Organization, 'id' | 'name' | 'kind' | 'url'>;
  degreeName: string;
  fieldOfStudy: string | null;
  level: EducationLevel | null;
  thesisTitle: string | null;
  thesisUrl: string | null;
  grade: string | null;
  description: string | null;
  locationText: string | null;
}

/** A position the owner held (§7). Stints reference it; it outlives a single contract. */
export interface Role extends Identified, TimeAwareFields, Timestamped {
  title: string;
  organization: Pick<Organization, 'id' | 'name' | 'kind' | 'url'> | null;
  description: string | null;
}

export interface Experience extends Identified, TimeAwareFields, Timestamped {
  organization: Pick<Organization, 'id' | 'name' | 'kind' | 'url'>;
  /** Always present: the registered role's title when one is linked, otherwise the stint's own. */
  roleTitle: string;
  role: Pick<Role, 'id' | 'title'> | null;
  employmentType: EmploymentType;
  locationText: string | null;
  description: string | null;
  achievements: string | null;
}

export interface ResearchProject extends Identified, TimeAwareFields, Timestamped {
  title: string;
  slug: string;
  summary: string | null;
  description: string | null;
  researchQuestion: string | null;
  methodology: string | null;
  outcome: string | null;
  organization: Pick<Organization, 'id' | 'name'> | null;
  researchAreas: Pick<ResearchArea, 'id' | 'name' | 'slug'>[];
}

export interface Project extends Identified, TimeAwareFields, Timestamped {
  title: string;
  slug: string;
  summary: string | null;
  description: string | null;
  roleTitle: string | null;
  repositoryUrl: string | null;
  liveUrl: string | null;
  outcome: string | null;
  lessonsLearned: string | null;
  organization: Pick<Organization, 'id' | 'name'> | null;
  technologies: string[];
  research: Pick<ResearchProject, 'id' | 'title' | 'slug'>[];
  publications: Pick<Publication, 'id' | 'title' | 'slug' | 'startDate'>[];
}

export interface Publication extends Identified, TimeAwareFields, Timestamped {
  title: string;
  slug: string;
  publicationType: PublicationType;
  venue: string | null;
  publisher: string | null;
  doi: string | null;
  abstract: string | null;
  keywords: string[];
  authors: string[];
  citationText: string | null;
  externalUrl: string | null;
  documentId: string | null;
}

export interface Skill extends Identified, TimeAwareFields {
  name: string;
  proficiency: SkillProficiency;
  description: string | null;
  yearsUsed: number | null;
  category: Pick<SkillCategory, 'id' | 'name' | 'slug'> | null;
}

export interface Achievement extends Identified, TimeAwareFields, Timestamped {
  title: string;
  kind: AchievementKind;
  organization: Pick<Organization, 'id' | 'name'> | null;
  description: string | null;
  locationText: string | null;
  relatedProjects: Pick<Project, 'id' | 'title' | 'slug'>[];
}

export interface Article extends Identified, TimeAwareFields, Timestamped {
  title: string;
  slug: string;
  excerpt: string | null;
  contentMd: string;
  publishState: PublishState;
  scheduledFor: string | null;
  publishedAt: string | null;
  readingMinutes: number | null;
  coverMedia: { id: string; altText: string | null } | null;
}

export interface TimelineEntry extends Identified, TimeAwareFields, Timestamped {
  title: string;
  summary: string | null;
  category: string | null;
  organization: Pick<Organization, 'id' | 'name'> | null;
}

export interface MediaAsset extends Identified, Timestamped {
  bucket: string;
  path: string;
  fileName: string;
  title: string | null;
  visibility: Visibility;
  mimeType: string;
  byteSize: number;
  mediaKind: MediaKind;
  altText: string | null;
  caption: string | null;
  description: string | null;
  width: number | null;
  height: number | null;
}

export interface DocumentRecord extends Identified, Timestamped {
  title: string;
  documentKind: DocumentKind;
  mediaAssetId: string;
  visibility: 'PUBLIC' | 'PRIVATE' | 'ADMIN_ONLY';
  description: string | null;
  issuedOn: string | null;
}

export interface MediaLink extends Identified {
  mediaAssetId: string;
  role: MediaRole;
  displayOrder: number;
}

export interface ExternalLink extends Identified {
  url: string;
  kind: string;
  label: string | null;
  displayOrder: number;
}

/* ------------------------------------------------------------------- portal configuration */

export interface Page extends Identified, Timestamped {
  kind: PageKind;
  title: string;
  slug: string;
  summary: string | null;
  heroHeading: string | null;
  heroSubheading: string | null;
  heroMedia: MediaAsset | null;
  heroCtaLabel: string | null;
  heroCtaDestination: string | null;
  publishState: PublishState;
  scheduledFor: string | null;
  publishedAt: string | null;
  displayOrder: number;
}

export interface PageSection extends Identified, Timestamped {
  pageId: string;
  kind: PageSectionKind;
  heading: string | null;
  bodyMd: string | null;
  media: MediaAsset | null;
  ctaLabel: string | null;
  ctaDestination: string | null;
  limitCount: number | null;
  isVisible: boolean;
  displayOrder: number;
}

export interface NavigationItem extends Identified, Timestamped {
  menu: NavigationMenu;
  label: string;
  destination: string;
  isExternal: boolean;
  isVisible: boolean;
  opensInNewTab: boolean;
  displayOrder: number;
}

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
  robotsPolicy: RobotsPolicy;
  maintenanceMode: boolean;
  maintenanceMessage: string | null;
  themeAccent: string | null;
  updatedAt: string;
}

export interface SectionSetting {
  section: SiteSection;
  isEnabled: boolean;
  displayOrder: number;
}

export interface Revision extends Identified {
  entityType: string;
  entityId: string;
  version: number;
  action: RevisionAction;
  summary: string | null;
  publishState: string | null;
  editorEmail: string | null;
  createdAt: string;
}

export interface TaxonomyTerm extends Identified {
  kind: TaxonomyKind;
  name: string;
  slug: string;
  description: string | null;
  parentId: string | null;
  displayOrder: number;
  isFeatured: boolean;
}

/** The public path family a content type publishes under (§50). */
export const taxonomyEntityPaths = {
  PROJECT: '/projects',
  PUBLICATION: '/publications',
  ARTICLE: '/writing',
  RESEARCH_PROJECT: '/research',
  EXPERIENCE: '/experience',
  EDUCATION: '/education',
  ACHIEVEMENT: '/achievements',
  SKILL: '/skills',
  PAGE: '/pages',
} as const;

export type TaxonomyEntityType = keyof typeof taxonomyEntityPaths;

/** One row of the permanent-link ledger (§51). */
export interface Redirect extends Identified, Timestamped {
  fromPath: string;
  toPath: string;
  kind: RedirectKind;
  reason: string | null;
  isActive: boolean;
  hitCount: number;
  lastHitAt: string | null;
}

/** A per-page metadata override (§26, §89). A missing row means "render your own defaults". */
export interface SeoRecord extends Identified, Timestamped {
  path: string;
  title: string | null;
  description: string | null;
  ogTitle: string | null;
  ogDescription: string | null;
  ogMediaId: string | null;
  canonicalOverride: string | null;
  robotsPolicy: RobotsPolicy | null;
}

/** A public search result (§17). `href` is resolved in SQL-free form so the layer above owns URLs. */
export interface SearchHit {
  id: string;
  entityType: TaxonomyEntityType;
  title: string;
  summary: string | null;
  slug: string | null;
  occurredOn: string | null;
  rank: number;
  /** Term names attached to the record, in display order. */
  terms: string[];
}

/** One URL offered to crawlers (§26). */
export interface SitemapEntry {
  path: string;
  lastModified: string;
  priority: number;
}
