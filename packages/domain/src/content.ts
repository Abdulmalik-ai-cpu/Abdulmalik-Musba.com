import type {
  AchievementKind,
  ArticleStatus,
  EducationLevel,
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
  status: ArticleStatus;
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
  documentKind: string;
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
