/**
 * The CMS registry (§12, §76). One table describes every manageable entity: its table, the
 * input-key to column mapping, what is searchable, how relations are stored and whether it
 * publishes. The admin API, the generic forms and the audit trail all read from here, so an
 * entity is added in one place instead of four.
 */

export interface RelationConfig {
  table: string;
  /** Column in the join table that points at the entity being edited. */
  localColumn: string;
  /** Column in the join table that points at the related record. */
  remoteColumn: string;
  /** Key in the validated input that carries the related ids. */
  inputKey: string;
  /** Columns the join table needs in addition to the two ids (for example `entity_type`). */
  fixed?: Readonly<Record<string, string>>;
}

export interface ContentEntityConfig {
  table: string;
  label: string;
  /** Validated input key -> database column. Only these keys can ever reach SQL. */
  columns: Record<string, string>;
  /** Columns holding text arrays; node-postgres maps JS arrays onto them. */
  arrayColumns?: readonly string[];
  searchColumns: readonly string[];
  defaultSort: { column: string; direction: 'asc' | 'desc' };
  slugColumn?: string;
  publishable: boolean;
  /**
   * Whether removal keeps the row. Sections belong to a page and carry no history of their own,
   * so they are removed outright; everything a visitor could cite stays recoverable (§87).
   */
  softDelete?: boolean;
  relations?: readonly RelationConfig[];
  /** Join tables that must be rewritten when the parent changes (page sections, links). */
  parent?: { column: string; inputKey: string };
  /** Public URL prefix for slug-addressed records; a slug change creates a 301 redirect. */
  publicPathPrefix?: string;
}

const timeAware = {
  startDate: 'start_date',
  endDate: 'end_date',
  isCurrent: 'is_current',
  status: 'status',
  displayOrder: 'display_order',
  visibility: 'visibility',
  isFeatured: 'is_featured',
  evidenceUrl: 'evidence_url',
} as const;

/** Search metadata every publishable record can override (§26, §89). */
const seoColumns = {
  seoTitle: 'seo_title',
  seoDescription: 'seo_description',
  robotsPolicy: 'robots_policy',
} as const;

/** The shared taxonomy register is attached to every publishable record (§18). */
function taxonomyRelation(entityType: string): RelationConfig {
  return {
    table: 'content_taxonomy',
    localColumn: 'entity_id',
    remoteColumn: 'term_id',
    inputKey: 'taxonomyTermIds',
    fixed: { entity_type: entityType },
  };
}

/** Articles carry the publishing lifecycle instead of the record lifecycle (§13). */
const articleTimeAware = {
  startDate: 'start_date',
  endDate: 'end_date',
  isCurrent: 'is_current',
  displayOrder: 'display_order',
  visibility: 'visibility',
  isFeatured: 'is_featured',
  evidenceUrl: 'evidence_url',
} as const;

export const contentEntities = {
  education: {
    table: 'education',
    label: 'Education record',
    columns: {
      institutionId: 'institution_id',
      degreeName: 'degree_name',
      fieldOfStudy: 'field_of_study',
      level: 'level',
      thesisTitle: 'thesis_title',
      thesisUrl: 'thesis_url',
      grade: 'grade',
      description: 'description',
      locationText: 'location_text',
      ...timeAware,
      ...seoColumns,
    },
    searchColumns: ['degree_name', 'field_of_study', 'thesis_title', 'description'],
    defaultSort: { column: 'start_date', direction: 'desc' },
    publishable: true,
    relations: [taxonomyRelation('education')],
  },
  experience: {
    table: 'experience',
    label: 'Experience',
    columns: {
      organizationId: 'organization_id',
      roleId: 'role_id',
      roleTitle: 'role_title',
      employmentType: 'employment_type',
      locationText: 'location_text',
      description: 'description',
      achievements: 'achievements',
      ...timeAware,
      ...seoColumns,
    },
    searchColumns: ['role_title', 'description', 'achievements'],
    defaultSort: { column: 'start_date', direction: 'desc' },
    publishable: true,
    relations: [taxonomyRelation('experience')],
  },
  role: {
    table: 'role',
    label: 'Role',
    columns: {
      title: 'title',
      organizationId: 'organization_id',
      description: 'description',
      ...timeAware,
      ...seoColumns,
    },
    searchColumns: ['title', 'description'],
    defaultSort: { column: 'start_date', direction: 'desc' },
    publishable: true,
    relations: [taxonomyRelation('role')],
  },
  research_project: {
    table: 'research_project',
    label: 'Research project',
    columns: {
      title: 'title',
      slug: 'slug',
      summary: 'summary',
      description: 'description',
      researchQuestion: 'research_question',
      methodology: 'methodology',
      outcome: 'outcome',
      organizationId: 'organization_id',
      ...timeAware,
      ...seoColumns,
    },
    searchColumns: ['title', 'slug', 'summary', 'description'],
    defaultSort: { column: 'start_date', direction: 'desc' },
    slugColumn: 'slug',
    publishable: true,
    publicPathPrefix: '/research',
    relations: [
      taxonomyRelation('research_project'),
      {
        table: 'research_project_area',
        localColumn: 'research_project_id',
        remoteColumn: 'research_area_id',
        inputKey: 'researchAreaIds',
      },
    ],
  },
  project: {
    table: 'project',
    label: 'Project',
    columns: {
      title: 'title',
      slug: 'slug',
      summary: 'summary',
      description: 'description',
      roleTitle: 'role_title',
      repositoryUrl: 'repository_url',
      liveUrl: 'live_url',
      outcome: 'outcome',
      lessonsLearned: 'lessons_learned',
      organizationId: 'organization_id',
      ...timeAware,
      ...seoColumns,
    },
    searchColumns: ['title', 'slug', 'summary', 'description'],
    defaultSort: { column: 'start_date', direction: 'desc' },
    slugColumn: 'slug',
    publishable: true,
    publicPathPrefix: '/projects',
    relations: [
      taxonomyRelation('project'),
      {
        table: 'project_skill',
        localColumn: 'project_id',
        remoteColumn: 'skill_id',
        inputKey: 'skillIds',
      },
      {
        table: 'project_research',
        localColumn: 'project_id',
        remoteColumn: 'research_project_id',
        inputKey: 'researchProjectIds',
      },
      {
        table: 'project_publication',
        localColumn: 'project_id',
        remoteColumn: 'publication_id',
        inputKey: 'publicationIds',
      },
    ],
  },
  publication: {
    table: 'publication',
    label: 'Publication',
    columns: {
      title: 'title',
      slug: 'slug',
      publicationType: 'publication_type',
      venue: 'venue',
      publisher: 'publisher',
      doi: 'doi',
      abstract: 'abstract',
      keywords: 'keywords',
      authors: 'authors',
      citationText: 'citation_text',
      externalUrl: 'external_url',
      documentId: 'document_id',
      ...timeAware,
      ...seoColumns,
    },
    arrayColumns: ['keywords', 'authors'],
    searchColumns: ['title', 'slug', 'venue', 'publisher', 'doi', 'abstract'],
    defaultSort: { column: 'start_date', direction: 'desc' },
    slugColumn: 'slug',
    publishable: true,
    publicPathPrefix: '/publications',
    relations: [taxonomyRelation('publication')],
  },
  skill: {
    table: 'skill',
    label: 'Skill',
    columns: {
      name: 'name',
      categoryId: 'category_id',
      proficiency: 'proficiency',
      description: 'description',
      yearsUsed: 'years_used',
      ...timeAware,
      ...seoColumns,
    },
    searchColumns: ['name', 'description'],
    defaultSort: { column: 'display_order', direction: 'asc' },
    publishable: true,
    relations: [taxonomyRelation('skill')],
  },
  achievement: {
    table: 'achievement',
    label: 'Achievement',
    columns: {
      title: 'title',
      kind: 'kind',
      organizationId: 'organization_id',
      description: 'description',
      locationText: 'location_text',
      ...timeAware,
      ...seoColumns,
    },
    searchColumns: ['title', 'description'],
    defaultSort: { column: 'start_date', direction: 'desc' },
    publishable: true,
    relations: [
      taxonomyRelation('achievement'),
      {
        table: 'achievement_project',
        localColumn: 'achievement_id',
        remoteColumn: 'project_id',
        inputKey: 'relatedProjectIds',
      },
    ],
  },
  article: {
    table: 'article',
    label: 'Article',
    columns: {
      title: 'title',
      slug: 'slug',
      excerpt: 'excerpt',
      contentMd: 'content_md',
      coverMediaId: 'cover_media_id',
      authorPersonId: 'author_person_id',
      readingMinutes: 'reading_minutes',
      ...articleTimeAware,
      ...seoColumns,
    },
    searchColumns: ['title', 'slug', 'excerpt', 'content_md'],
    defaultSort: { column: 'created_at', direction: 'desc' },
    slugColumn: 'slug',
    publishable: true,
    publicPathPrefix: '/writing',
    relations: [taxonomyRelation('article')],
  },
  timeline_entry: {
    table: 'timeline_entry',
    label: 'Timeline entry',
    columns: {
      title: 'title',
      summary: 'summary',
      category: 'category',
      organizationId: 'organization_id',
      ...timeAware,
      ...seoColumns,
    },
    searchColumns: ['title', 'summary', 'category'],
    defaultSort: { column: 'start_date', direction: 'desc' },
    publishable: true,
    relations: [taxonomyRelation('timeline_entry')],
  },
  organization: {
    table: 'organization',
    label: 'Organization',
    columns: {
      name: 'name',
      slug: 'slug',
      kind: 'kind',
      url: 'url',
      description: 'description',
      locationText: 'location_text',
    },
    searchColumns: ['name', 'slug', 'description'],
    defaultSort: { column: 'name', direction: 'asc' },
    slugColumn: 'slug',
    publishable: false,
  },
  research_area: {
    table: 'research_area',
    label: 'Research area',
    columns: {
      name: 'name',
      slug: 'slug',
      description: 'description',
      displayOrder: 'display_order',
      visibility: 'visibility',
    },
    searchColumns: ['name', 'slug', 'description'],
    defaultSort: { column: 'display_order', direction: 'asc' },
    slugColumn: 'slug',
    publishable: false,
  },
  skill_category: {
    table: 'skill_category',
    label: 'Skill category',
    columns: {
      name: 'name',
      slug: 'slug',
      description: 'description',
      displayOrder: 'display_order',
    },
    searchColumns: ['name', 'slug', 'description'],
    defaultSort: { column: 'display_order', direction: 'asc' },
    slugColumn: 'slug',
    publishable: false,
  },
  taxonomy_term: {
    table: 'taxonomy_term',
    label: 'Taxonomy term',
    columns: {
      vocabulary: 'vocabulary',
      name: 'name',
      slug: 'slug',
      description: 'description',
      displayOrder: 'display_order',
      visibility: 'visibility',
    },
    searchColumns: ['name', 'slug', 'description'],
    defaultSort: { column: 'display_order', direction: 'asc' },
    slugColumn: 'slug',
    publishable: false,
  },
  page: {
    table: 'page',
    label: 'Page',
    columns: {
      kind: 'kind',
      title: 'title',
      slug: 'slug',
      summary: 'summary',
      heroHeading: 'hero_heading',
      heroSubheading: 'hero_subheading',
      heroMediaId: 'hero_media_id',
      heroCtaLabel: 'hero_cta_label',
      heroCtaDestination: 'hero_cta_destination',
      displayOrder: 'display_order',
      ...seoColumns,
    },
    searchColumns: ['title', 'slug', 'summary'],
    defaultSort: { column: 'display_order', direction: 'asc' },
    slugColumn: 'slug',
    publishable: true,
    publicPathPrefix: '/pages',
    relations: [taxonomyRelation('page')],
  },
  page_section: {
    table: 'page_section',
    label: 'Page section',
    columns: {
      kind: 'kind',
      heading: 'heading',
      bodyMd: 'body_md',
      mediaId: 'media_id',
      ctaLabel: 'cta_label',
      ctaDestination: 'cta_destination',
      limitCount: 'limit_count',
      isVisible: 'is_visible',
      displayOrder: 'display_order',
    },
    searchColumns: ['heading', 'body_md'],
    defaultSort: { column: 'display_order', direction: 'asc' },
    publishable: false,
    softDelete: false,
    parent: { column: 'page_id', inputKey: 'pageId' },
  },
  navigation_item: {
    table: 'navigation_item',
    label: 'Navigation item',
    columns: {
      menu: 'menu',
      label: 'label',
      destination: 'destination',
      isExternal: 'is_external',
      isVisible: 'is_visible',
      opensInNewTab: 'opens_in_new_tab',
      displayOrder: 'display_order',
    },
    searchColumns: ['label', 'destination'],
    defaultSort: { column: 'display_order', direction: 'asc' },
    publishable: false,
  },
  document: {
    table: 'document',
    label: 'Document',
    columns: {
      title: 'title',
      documentKind: 'document_kind',
      mediaAssetId: 'media_asset_id',
      visibility: 'visibility',
      description: 'description',
      issuedOn: 'issued_on',
    },
    searchColumns: ['title', 'description'],
    defaultSort: { column: 'created_at', direction: 'desc' },
    publishable: false,
  },
} as const satisfies Record<string, ContentEntityConfig>;

export type ContentEntityKey = keyof typeof contentEntities;

export function isContentEntity(key: string): key is ContentEntityKey {
  return Object.hasOwn(contentEntities, key);
}

export function contentEntity(key: string): ContentEntityConfig {
  if (!isContentEntity(key)) {
    throw new Error(`Unknown content entity: ${key}`);
  }
  return contentEntities[key];
}

export const publishableEntityKeys = (Object.keys(contentEntities) as ContentEntityKey[]).filter(
  (key) => contentEntities[key].publishable,
);
