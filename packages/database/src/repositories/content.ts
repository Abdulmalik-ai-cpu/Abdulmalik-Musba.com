import type {
  Achievement,
  Article,
  Education,
  Experience,
  Project,
  Publication,
  ResearchProject,
  Role,
  Skill,
  TimelineEntry,
  TimeAwareFields,
  Visibility,
} from '@portfolio/domain';
import type { QueryResultRow } from 'pg';
import type { SqlExecutor } from '../sql';

export interface ListOptions {
  limit?: number;
  featuredOnly?: boolean;
}

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 200;

function resolveLimit(options: ListOptions): number {
  return Math.min(Math.max(options.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);
}

/**
 * The public gate (§13, §52): the lifecycle says published, or the record is scheduled and its
 * moment has passed. Evaluating the clock in SQL means a scheduled record becomes public on
 * server time even if no job has run; `publish-due` only tidies the stored state (§85).
 */
function publishedNow(alias: string): string {
  return `(${alias}.publish_state = 'PUBLISHED' or (${alias}.publish_state = 'SCHEDULED' and ${alias}.scheduled_for <= now()))`;
}

interface TimeAwareRow extends QueryResultRow {
  startDate: string | null;
  endDate: string | null;
  isCurrent: boolean;
  displayOrder: number;
  visibility: Visibility;
  isFeatured: boolean;
  evidenceUrl: string | null;
}

function timeAware(row: TimeAwareRow): TimeAwareFields {
  return {
    startDate: row.startDate,
    endDate: row.endDate,
    isCurrent: row.isCurrent,
    displayOrder: row.displayOrder,
    visibility: row.visibility,
    isFeatured: row.isFeatured,
    evidenceUrl: row.evidenceUrl,
  };
}

interface EducationRow extends TimeAwareRow {
  id: string;
  degreeName: string;
  fieldOfStudy: string | null;
  level: Education['level'];
  thesisTitle: string | null;
  thesisUrl: string | null;
  grade: string | null;
  description: string | null;
  locationText: string | null;
  createdAt: Date;
  updatedAt: Date;
  institutionId: string;
  institutionName: string;
  institutionKind: Education['institution']['kind'];
  institutionUrl: string | null;
}

export async function listPublicEducation(
  db: SqlExecutor,
  options: ListOptions = {},
): Promise<Education[]> {
  const result = await db.query<EducationRow>(
    `select
       e.id, e.degree_name as "degreeName", e.field_of_study as "fieldOfStudy", e.level,
       e.thesis_title as "thesisTitle", e.thesis_url as "thesisUrl", e.grade, e.description,
       e.location_text as "locationText", e.start_date as "startDate", e.end_date as "endDate",
       e.is_current as "isCurrent", e.display_order as "displayOrder", e.visibility,
       e.is_featured as "isFeatured", e.evidence_url as "evidenceUrl",
       e.created_at as "createdAt", e.updated_at as "updatedAt",
       o.id as "institutionId", o.name as "institutionName", o.kind as "institutionKind",
       o.url as "institutionUrl"
     from education e
     join organization o on o.id = e.institution_id and o.deleted_at is null
     where e.visibility = 'PUBLIC' and e.deleted_at is null
       and ${publishedNow('e')}
       and ($2::boolean is false or e.is_featured)
     order by e.is_featured desc, e.display_order asc, e.start_date desc
     limit $1`,
    [resolveLimit(options), options.featuredOnly ?? false],
  );

  return result.rows.map((row) => ({
    id: row.id,
    degreeName: row.degreeName,
    fieldOfStudy: row.fieldOfStudy,
    level: row.level,
    thesisTitle: row.thesisTitle,
    thesisUrl: row.thesisUrl,
    grade: row.grade,
    description: row.description,
    locationText: row.locationText,
    institution: {
      id: row.institutionId,
      name: row.institutionName,
      kind: row.institutionKind,
      url: row.institutionUrl,
    },
    ...timeAware(row),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
}

interface ExperienceRow extends TimeAwareRow {
  id: string;
  roleId: string | null;
  roleTitle: string;
  employmentType: Experience['employmentType'];
  locationText: string | null;
  description: string | null;
  achievements: string | null;
  createdAt: Date;
  updatedAt: Date;
  organizationId: string;
  organizationName: string;
  organizationKind: Experience['organization']['kind'];
  organizationUrl: string | null;
}

export async function listPublicExperience(
  db: SqlExecutor,
  options: ListOptions = {},
): Promise<Experience[]> {
  const result = await db.query<ExperienceRow>(
    `select
       x.id, x.role_id as "roleId", coalesce(r.title, x.role_title) as "roleTitle",
       x.employment_type as "employmentType",
       x.location_text as "locationText", x.description, x.achievements,
       x.start_date as "startDate", x.end_date as "endDate", x.is_current as "isCurrent",
       x.display_order as "displayOrder", x.visibility, x.is_featured as "isFeatured",
       x.evidence_url as "evidenceUrl", x.created_at as "createdAt", x.updated_at as "updatedAt",
       o.id as "organizationId", o.name as "organizationName", o.kind as "organizationKind",
       o.url as "organizationUrl"
     from experience x
     join organization o on o.id = x.organization_id and o.deleted_at is null
     left join role r on r.id = x.role_id
     where x.visibility = 'PUBLIC' and x.deleted_at is null
       and ${publishedNow('x')}
       and ($2::boolean is false or x.is_featured)
     order by x.is_featured desc, x.display_order asc, x.start_date desc
     limit $1`,
    [resolveLimit(options), options.featuredOnly ?? false],
  );

  return result.rows.map((row) => ({
    id: row.id,
    roleTitle: row.roleTitle,
    role: row.roleId === null ? null : { id: row.roleId, title: row.roleTitle },
    employmentType: row.employmentType,
    locationText: row.locationText,
    description: row.description,
    achievements: row.achievements,
    organization: {
      id: row.organizationId,
      name: row.organizationName,
      kind: row.organizationKind,
      url: row.organizationUrl,
    },
    ...timeAware(row),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
}

interface RoleRow extends TimeAwareRow {
  id: string;
  title: string;
  description: string | null;
  createdAt: Date;
  updatedAt: Date;
  organizationId: string | null;
  organizationName: string | null;
  organizationKind: NonNullable<Role['organization']>['kind'] | null;
  organizationUrl: string | null;
}

/** The role register (§7). A soft-deleted organization leaves the role without one. */
export async function listPublicRoles(db: SqlExecutor, options: ListOptions = {}): Promise<Role[]> {
  const result = await db.query<RoleRow>(
    `select
       r.id, r.title, r.description,
       r.start_date as "startDate", r.end_date as "endDate", r.is_current as "isCurrent",
       r.display_order as "displayOrder", r.visibility, r.is_featured as "isFeatured",
       r.evidence_url as "evidenceUrl", r.created_at as "createdAt", r.updated_at as "updatedAt",
       o.id as "organizationId", o.name as "organizationName", o.kind as "organizationKind",
       o.url as "organizationUrl"
     from role r
     left join organization o on o.id = r.organization_id and o.deleted_at is null
     where r.visibility = 'PUBLIC' and r.deleted_at is null
       and ${publishedNow('r')}
       and ($2::boolean is false or r.is_featured)
     order by r.is_featured desc, r.display_order asc, r.start_date desc
     limit $1`,
    [resolveLimit(options), options.featuredOnly ?? false],
  );

  return result.rows.map((row) => {
    const organization =
      row.organizationId && row.organizationName && row.organizationKind
        ? {
            id: row.organizationId,
            name: row.organizationName,
            kind: row.organizationKind,
            url: row.organizationUrl,
          }
        : null;

    return {
      id: row.id,
      title: row.title,
      description: row.description,
      organization,
      ...timeAware(row),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  });
}

interface ResearchAreaRef {
  id: string;
  name: string;
  slug: string;
}

interface ResearchProjectRow extends TimeAwareRow {
  id: string;
  title: string;
  slug: string;
  summary: string | null;
  description: string | null;
  researchQuestion: string | null;
  methodology: string | null;
  outcome: string | null;
  createdAt: Date;
  updatedAt: Date;
  orgId: string | null;
  orgName: string | null;
  researchAreas: ResearchAreaRef[];
  seoTitle: string | null;
  seoDescription: string | null;
  robotsPolicy: ResearchProject['robotsPolicy'];
}

const researchProjectSelect = `
  select
    r.id, r.title, r.slug, r.summary, r.description, r.research_question as "researchQuestion",
    r.methodology, r.outcome, r.start_date as "startDate", r.end_date as "endDate",
    r.is_current as "isCurrent", r.display_order as "displayOrder", r.visibility,
    r.is_featured as "isFeatured", r.evidence_url as "evidenceUrl",
    r.seo_title as "seoTitle", r.seo_description as "seoDescription",
    r.robots_policy as "robotsPolicy",
    r.created_at as "createdAt", r.updated_at as "updatedAt",
    o.id as "orgId", o.name as "orgName",
    coalesce((
      select json_agg(json_build_object('id', ra.id, 'name', ra.name, 'slug', ra.slug)
                      order by ra.display_order, ra.name)
        from research_project_area rpa
        join research_area ra on ra.id = rpa.research_area_id
       where rpa.research_project_id = r.id
         and ra.visibility = 'PUBLIC' and ra.deleted_at is null
    ), '[]'::json) as "researchAreas"
  from research_project r
  left join organization o on o.id = r.organization_id and o.deleted_at is null
`;

function mapResearchProject(row: ResearchProjectRow): ResearchProject {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    summary: row.summary,
    description: row.description,
    researchQuestion: row.researchQuestion,
    methodology: row.methodology,
    outcome: row.outcome,
    organization: row.orgId && row.orgName ? { id: row.orgId, name: row.orgName } : null,
    researchAreas: row.researchAreas,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    robotsPolicy: row.robotsPolicy,
    ...timeAware(row),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listPublicResearchProjects(
  db: SqlExecutor,
  options: ListOptions = {},
): Promise<ResearchProject[]> {
  const result = await db.query<ResearchProjectRow>(
    `${researchProjectSelect}
     where r.visibility = 'PUBLIC' and r.deleted_at is null
       and ${publishedNow('r')}
       and ($2::boolean is false or r.is_featured)
     order by r.is_featured desc, r.display_order asc, r.start_date desc nulls last
     limit $1`,
    [resolveLimit(options), options.featuredOnly ?? false],
  );

  return result.rows.map(mapResearchProject);
}

/** Research detail: the project plus the work it produced, for the §9 research page. */
export interface ResearchProjectDetail extends ResearchProject {
  publications: Array<Pick<Publication, 'id' | 'title' | 'slug'>>;
  projects: Array<Pick<Project, 'id' | 'title' | 'slug'>>;
}

export async function getPublicResearchProjectBySlug(
  db: SqlExecutor,
  slug: string,
): Promise<ResearchProjectDetail | null> {
  const result = await db.query<ResearchProjectRow>(
    `${researchProjectSelect} where r.slug = $1 and r.visibility = 'PUBLIC'
       and r.deleted_at is null and ${publishedNow('r')} limit 1`,
    [slug],
  );

  const row = result.rows[0];
  if (!row) return null;

  const [publications, projects] = await Promise.all([
    db.query<{ id: string; title: string; slug: string }>(
      `select p.id, p.title, p.slug
         from publication_research rp
         join publication p on p.id = rp.publication_id
        where rp.research_project_id = $1 and p.visibility = 'PUBLIC' and p.deleted_at is null
          and ${publishedNow('p')}
        order by p.start_date desc, p.title`,
      [row.id],
    ),
    db.query<{ id: string; title: string; slug: string }>(
      `select p.id, p.title, p.slug
         from project_research pr
         join project p on p.id = pr.project_id
        where pr.research_project_id = $1 and p.visibility = 'PUBLIC' and p.deleted_at is null
          and ${publishedNow('p')}
        order by pr.display_order, p.title`,
      [row.id],
    ),
  ]);

  return { ...mapResearchProject(row), publications: publications.rows, projects: projects.rows };
}

export interface PublicResearchArea {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  displayOrder: number;
}

/** Research interests (§9). Areas are a taxonomy, so the gate is visibility alone. */
export async function listPublicResearchAreas(
  db: SqlExecutor,
  options: ListOptions = {},
): Promise<PublicResearchArea[]> {
  const result = await db.query<PublicResearchArea>(
    `select id, name, slug, description, display_order as "displayOrder"
       from research_area
      where visibility = 'PUBLIC' and deleted_at is null
      order by display_order asc, name asc
      limit $1`,
    [resolveLimit(options)],
  );

  return result.rows;
}

interface ProjectRow extends TimeAwareRow {
  id: string;
  title: string;
  slug: string;
  summary: string | null;
  description: string | null;
  roleTitle: string | null;
  repositoryUrl: string | null;
  liveUrl: string | null;
  outcome: string | null;
  lessonsLearned: string | null;
  createdAt: Date;
  updatedAt: Date;
  orgId: string | null;
  orgName: string | null;
  technologies: string[];
  seoTitle: string | null;
  seoDescription: string | null;
  robotsPolicy: Project['robotsPolicy'];
}

const projectSelect = `
  select
    p.id, p.title, p.slug, p.summary, p.description, p.role_title as "roleTitle",
    p.repository_url as "repositoryUrl", p.live_url as "liveUrl", p.outcome,
    p.lessons_learned as "lessonsLearned", p.start_date as "startDate", p.end_date as "endDate",
    p.is_current as "isCurrent", p.display_order as "displayOrder", p.visibility,
    p.is_featured as "isFeatured", p.evidence_url as "evidenceUrl",
    p.seo_title as "seoTitle", p.seo_description as "seoDescription",
    p.robots_policy as "robotsPolicy",
    p.created_at as "createdAt", p.updated_at as "updatedAt",
    o.id as "orgId", o.name as "orgName",
    coalesce((
      select json_agg(s.name order by s.display_order, s.name)
        from project_skill ps
        join skill s on s.id = ps.skill_id
       where ps.project_id = p.id and s.visibility = 'PUBLIC' and s.deleted_at is null
       and ${publishedNow('s')}
    ), '[]'::json) as "technologies"
  from project p
  left join organization o on o.id = p.organization_id and o.deleted_at is null
`;

function mapProject(row: ProjectRow): Project {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    summary: row.summary,
    description: row.description,
    roleTitle: row.roleTitle,
    repositoryUrl: row.repositoryUrl,
    liveUrl: row.liveUrl,
    outcome: row.outcome,
    lessonsLearned: row.lessonsLearned,
    organization: row.orgId && row.orgName ? { id: row.orgId, name: row.orgName } : null,
    technologies: row.technologies,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    robotsPolicy: row.robotsPolicy,
    research: [],
    publications: [],
    ...timeAware(row),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listPublicProjects(
  db: SqlExecutor,
  options: ListOptions = {},
): Promise<Project[]> {
  const result = await db.query<ProjectRow>(
    `${projectSelect}
     where p.visibility = 'PUBLIC' and p.deleted_at is null
       and ${publishedNow('p')}
       and ($2::boolean is false or p.is_featured)
     order by p.is_featured desc, p.display_order asc, p.start_date desc nulls last
     limit $1`,
    [resolveLimit(options), options.featuredOnly ?? false],
  );

  return result.rows.map(mapProject);
}

/** Project detail including the §19 relationship graph (research and publications). */
export async function getPublicProjectBySlug(
  db: SqlExecutor,
  slug: string,
): Promise<Project | null> {
  const result = await db.query<ProjectRow>(
    `${projectSelect} where p.slug = $1 and p.visibility = 'PUBLIC' and p.deleted_at is null
       and ${publishedNow('p')} limit 1`,
    [slug],
  );

  const row = result.rows[0];
  if (!row) return null;

  const [research, publications] = await Promise.all([
    db.query<{ id: string; title: string; slug: string }>(
      `select r.id, r.title, r.slug
         from project_research pr
         join research_project r on r.id = pr.research_project_id
        where pr.project_id = $1 and r.visibility = 'PUBLIC' and r.deleted_at is null
       and ${publishedNow('r')}
        order by pr.display_order, r.title`,
      [row.id],
    ),
    db.query<{ id: string; title: string; slug: string; startDate: string | null }>(
      `select p.id, p.title, p.slug, p.start_date as "startDate"
         from project_publication pp
         join publication p on p.id = pp.publication_id
        where pp.project_id = $1 and p.visibility = 'PUBLIC' and p.deleted_at is null
       and ${publishedNow('p')}
        order by pp.display_order, p.start_date desc`,
      [row.id],
    ),
  ]);

  return {
    ...mapProject(row),
    research: research.rows,
    publications: publications.rows.map((publication) => ({
      id: publication.id,
      title: publication.title,
      slug: publication.slug,
      startDate: publication.startDate,
    })),
  };
}

interface PublicationRow extends TimeAwareRow {
  id: string;
  title: string;
  slug: string;
  publicationType: Publication['publicationType'];
  venue: string | null;
  publisher: string | null;
  doi: string | null;
  abstract: string | null;
  keywords: string[];
  authors: string[];
  citationText: string | null;
  externalUrl: string | null;
  documentId: string | null;
  createdAt: Date;
  updatedAt: Date;
  seoTitle: string | null;
  seoDescription: string | null;
  robotsPolicy: Publication['robotsPolicy'];
}

export async function listPublicPublications(
  db: SqlExecutor,
  options: ListOptions = {},
): Promise<Publication[]> {
  const result = await db.query<PublicationRow>(
    `select
       p.id, p.title, p.slug, p.publication_type as "publicationType", p.venue, p.publisher,
       p.doi, p.abstract, p.keywords, p.authors, p.citation_text as "citationText",
       p.external_url as "externalUrl", p.document_id as "documentId",
       p.start_date as "startDate", p.end_date as "endDate", p.is_current as "isCurrent",
       p.display_order as "displayOrder", p.visibility, p.is_featured as "isFeatured",
       p.evidence_url as "evidenceUrl", p.seo_title as "seoTitle",
       p.seo_description as "seoDescription", p.robots_policy as "robotsPolicy",
       p.created_at as "createdAt", p.updated_at as "updatedAt"
     from publication p
     where p.visibility = 'PUBLIC' and p.deleted_at is null
       and ${publishedNow('p')}
       and ($2::boolean is false or p.is_featured)
     order by p.is_featured desc, p.start_date desc, p.display_order asc
     limit $1`,
    [resolveLimit(options), options.featuredOnly ?? false],
  );

  return result.rows.map(mapPublication);
}

function mapPublication(row: PublicationRow): Publication {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    publicationType: row.publicationType,
    venue: row.venue,
    publisher: row.publisher,
    doi: row.doi,
    abstract: row.abstract,
    keywords: row.keywords,
    authors: row.authors,
    citationText: row.citationText,
    externalUrl: row.externalUrl,
    documentId: row.documentId,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    robotsPolicy: row.robotsPolicy,
    ...timeAware(row),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** A publication's own page (§50: /publications/publication-name) plus its §19 relationships. */
export interface PublicationDetail extends Publication {
  research: Array<Pick<ResearchProject, 'id' | 'title' | 'slug'>>;
  projects: Array<Pick<Project, 'id' | 'title' | 'slug'>>;
}

const publicationSelect = `
  select
    p.id, p.title, p.slug, p.publication_type as "publicationType", p.venue, p.publisher,
    p.doi, p.abstract, p.keywords, p.authors, p.citation_text as "citationText",
    p.external_url as "externalUrl", p.document_id as "documentId",
    p.start_date as "startDate", p.end_date as "endDate", p.is_current as "isCurrent",
    p.display_order as "displayOrder", p.visibility, p.is_featured as "isFeatured",
    p.evidence_url as "evidenceUrl", p.seo_title as "seoTitle",
    p.seo_description as "seoDescription", p.robots_policy as "robotsPolicy",
    p.created_at as "createdAt", p.updated_at as "updatedAt"
  from publication p
`;

export async function getPublicPublicationBySlug(
  db: SqlExecutor,
  slug: string,
): Promise<PublicationDetail | null> {
  const result = await db.query<PublicationRow>(
    `${publicationSelect}
      where p.slug = $1 and p.visibility = 'PUBLIC' and p.deleted_at is null
        and ${publishedNow('p')}
      limit 1`,
    [slug],
  );

  const row = result.rows[0];
  if (!row) return null;

  const [research, projects] = await Promise.all([
    db.query<{ id: string; title: string; slug: string }>(
      `select r.id, r.title, r.slug
         from publication_research pr
         join research_project r on r.id = pr.research_project_id
        where pr.publication_id = $1 and r.visibility = 'PUBLIC' and r.deleted_at is null
          and ${publishedNow('r')}
        order by r.title`,
      [row.id],
    ),
    db.query<{ id: string; title: string; slug: string }>(
      `select p.id, p.title, p.slug
         from project_publication pp
         join project p on p.id = pp.project_id
        where pp.publication_id = $1 and p.visibility = 'PUBLIC' and p.deleted_at is null
          and ${publishedNow('p')}
        order by pp.display_order, p.title`,
      [row.id],
    ),
  ]);

  return { ...mapPublication(row), research: research.rows, projects: projects.rows };
}

interface SkillRow extends TimeAwareRow {
  id: string;
  name: string;
  proficiency: Skill['proficiency'];
  description: string | null;
  yearsUsed: number | null;
  categoryId: string | null;
  categoryName: string | null;
  categorySlug: string | null;
}

export async function listPublicSkills(
  db: SqlExecutor,
  options: ListOptions = {},
): Promise<Skill[]> {
  const result = await db.query<SkillRow>(
    `select
       s.id, s.name, s.proficiency, s.description, s.years_used as "yearsUsed",
       s.start_date as "startDate", s.end_date as "endDate", s.is_current as "isCurrent",
       s.display_order as "displayOrder", s.visibility, s.is_featured as "isFeatured",
       s.evidence_url as "evidenceUrl",
       c.id as "categoryId", c.name as "categoryName", c.slug as "categorySlug"
     from skill s
     left join skill_category c on c.id = s.category_id and c.deleted_at is null
     where s.visibility = 'PUBLIC' and s.deleted_at is null
       and ${publishedNow('s')}
       and ($2::boolean is false or s.is_featured)
     order by c.display_order asc nulls last, s.display_order asc, s.name asc
     limit $1`,
    [resolveLimit(options), options.featuredOnly ?? false],
  );

  return result.rows.map((row) => ({
    id: row.id,
    name: row.name,
    proficiency: row.proficiency,
    description: row.description,
    yearsUsed: row.yearsUsed,
    category:
      row.categoryId && row.categoryName && row.categorySlug
        ? { id: row.categoryId, name: row.categoryName, slug: row.categorySlug }
        : null,
    ...timeAware(row),
  }));
}

interface AchievementRow extends TimeAwareRow {
  id: string;
  title: string;
  kind: Achievement['kind'];
  description: string | null;
  locationText: string | null;
  createdAt: Date;
  updatedAt: Date;
  orgId: string | null;
  orgName: string | null;
  relatedProjects: Array<{ id: string; title: string; slug: string }>;
}

export async function listPublicAchievements(
  db: SqlExecutor,
  options: ListOptions = {},
): Promise<Achievement[]> {
  const result = await db.query<AchievementRow>(
    `select
       a.id, a.title, a.kind, a.description, a.location_text as "locationText",
       a.start_date as "startDate", a.end_date as "endDate", a.is_current as "isCurrent",
       a.display_order as "displayOrder", a.visibility, a.is_featured as "isFeatured",
       a.evidence_url as "evidenceUrl", a.created_at as "createdAt", a.updated_at as "updatedAt",
       o.id as "orgId", o.name as "orgName",
       coalesce((
         select json_agg(json_build_object('id', p.id, 'title', p.title, 'slug', p.slug)
                         order by p.title)
           from achievement_project ap
           join project p on p.id = ap.project_id
          where ap.achievement_id = a.id and p.visibility = 'PUBLIC' and p.deleted_at is null
       and ${publishedNow('p')}
       ), '[]'::json) as "relatedProjects"
     from achievement a
     left join organization o on o.id = a.organization_id and o.deleted_at is null
     where a.visibility = 'PUBLIC' and a.deleted_at is null
       and ${publishedNow('a')}
       and ($2::boolean is false or a.is_featured)
     order by a.is_featured desc, a.display_order asc, a.start_date desc
     limit $1`,
    [resolveLimit(options), options.featuredOnly ?? false],
  );

  return result.rows.map((row) => ({
    id: row.id,
    title: row.title,
    kind: row.kind,
    description: row.description,
    locationText: row.locationText,
    organization: row.orgId && row.orgName ? { id: row.orgId, name: row.orgName } : null,
    relatedProjects: row.relatedProjects,
    ...timeAware(row),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
}

interface ArticleRow extends TimeAwareRow {
  id: string;
  publishState: Article['publishState'];
  scheduledFor: Date | null;
  title: string;
  slug: string;
  excerpt: string | null;
  contentMd: string;
  publishedAt: Date | null;
  readingMinutes: number | null;
  createdAt: Date;
  updatedAt: Date;
  coverId: string | null;
  coverAltText: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  robotsPolicy: Article['robotsPolicy'];
}

const articleSelect = `
  select
    a.id, a.title, a.slug, a.excerpt, a.content_md as "contentMd", a.publish_state as "publishState",
    a.scheduled_for as "scheduledFor",
    a.published_at as "publishedAt", a.reading_minutes as "readingMinutes",
    a.start_date as "startDate", a.end_date as "endDate", a.is_current as "isCurrent",
    a.display_order as "displayOrder", a.visibility, a.is_featured as "isFeatured",
    a.evidence_url as "evidenceUrl", a.seo_title as "seoTitle",
    a.seo_description as "seoDescription", a.robots_policy as "robotsPolicy",
    a.created_at as "createdAt", a.updated_at as "updatedAt",
    m.id as "coverId", m.alt_text as "coverAltText"
  from article a
  left join media_asset m
    on m.id = a.cover_media_id and m.visibility = 'PUBLIC' and m.deleted_at is null
`;

/** Drafts and future-scheduled articles never leak (§13, §17). */
const articleGate = `a.visibility = 'PUBLIC' and a.deleted_at is null
       and ${publishedNow('a')}
       and (a.published_at is null or a.published_at <= now())`;

function mapArticle(row: ArticleRow): Article {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    excerpt: row.excerpt,
    contentMd: row.contentMd,
    publishState: row.publishState,
    scheduledFor: row.scheduledFor ? row.scheduledFor.toISOString() : null,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    readingMinutes: row.readingMinutes,
    coverMedia: row.coverId ? { id: row.coverId, altText: row.coverAltText } : null,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    robotsPolicy: row.robotsPolicy,
    ...timeAware(row),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Articles the public may read: PUBLISHED with a publication moment in the past, or SCHEDULED
 * whose moment has arrived. Drafts and future-scheduled articles never leak (§13, §17).
 */
export async function listPublishedArticles(
  db: SqlExecutor,
  options: ListOptions = {},
): Promise<Article[]> {
  const result = await db.query<ArticleRow>(
    `${articleSelect}
     where ${articleGate}
       and ($2::boolean is false or a.is_featured)
     order by a.is_featured desc, coalesce(a.published_at, a.scheduled_for) desc
     limit $1`,
    [resolveLimit(options), options.featuredOnly ?? false],
  );

  return result.rows.map(mapArticle);
}

/** One article for the reading page, under the same gate as the listing. */
export async function getPublicArticleBySlug(
  db: SqlExecutor,
  slug: string,
): Promise<Article | null> {
  const result = await db.query<ArticleRow>(
    `${articleSelect} where a.slug = $1 and ${articleGate} limit 1`,
    [slug],
  );

  const row = result.rows[0];
  return row ? mapArticle(row) : null;
}

interface TimelineRow extends TimeAwareRow {
  id: string;
  title: string;
  summary: string | null;
  category: string | null;
  createdAt: Date;
  updatedAt: Date;
  orgId: string | null;
  orgName: string | null;
}

export async function listPublicTimeline(
  db: SqlExecutor,
  options: ListOptions = {},
): Promise<TimelineEntry[]> {
  const result = await db.query<TimelineRow>(
    `select
       t.id, t.title, t.summary, t.category, t.start_date as "startDate", t.end_date as "endDate",
       t.is_current as "isCurrent", t.display_order as "displayOrder", t.visibility,
       t.is_featured as "isFeatured", t.evidence_url as "evidenceUrl",
       t.created_at as "createdAt", t.updated_at as "updatedAt",
       o.id as "orgId", o.name as "orgName"
     from timeline_entry t
     left join organization o on o.id = t.organization_id and o.deleted_at is null
     where t.visibility = 'PUBLIC' and t.deleted_at is null
       and ${publishedNow('t')}
       and ($2::boolean is false or t.is_featured)
     order by t.start_date desc, t.display_order asc
     limit $1`,
    [resolveLimit(options), options.featuredOnly ?? false],
  );

  return result.rows.map((row) => ({
    id: row.id,
    title: row.title,
    summary: row.summary,
    category: row.category,
    organization: row.orgId && row.orgName ? { id: row.orgId, name: row.orgName } : null,
    ...timeAware(row),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
}
