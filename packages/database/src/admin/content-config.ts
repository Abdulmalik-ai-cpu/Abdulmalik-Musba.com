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
    },
    searchColumns: ['degree_name', 'field_of_study', 'thesis_title', 'description'],
    defaultSort: { column: 'start_date', direction: 'desc' },
    publishable: true,
    relations: [
      {
        table: 'education_taxonomy',
        localColumn: 'education_id',
        remoteColumn: 'term_id',
        inputKey: 'taxonomyTermIds',
      },
    ],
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
    },
    searchColumns: ['role_title', 'description', 'achievements'],
    defaultSort: { column: 'start_date', direction: 'desc' },
    publishable: true,
    relations: [
      {
        table: 'experience_taxonomy',
        localColumn: 'experience_id',
        remoteColumn: 'term_id',
        inputKey: 'taxonomyTermIds',
      },
    ],
  },
  role: {
    table: 'role',
    label: 'Role',
    columns: {
      title: 'title',
      organizationId: 'organization_id',
      description: 'description',
      ...timeAware,
    },
    searchColumns: ['title', 'description'],
    defaultSort: { column: 'start_date', direction: 'desc' },
    publishable: true,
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
    },
    searchColumns: ['title', 'slug', 'summary', 'description'],
    defaultSort: { column: 'start_date', direction: 'desc' },
    slugColumn: 'slug',
    publishable: true,
    relations: [
      {
        table: 'research_project_area',
        localColumn: 'research_project_id',
        remoteColumn: 'research_area_id',
        inputKey: 'researchAreaIds',
      },
      {
        table: 'research_project_taxonomy',
        localColumn: 'research_project_id',
        remoteColumn: 'term_id',
        inputKey: 'taxonomyTermIds',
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
    },
    searchColumns: ['title', 'slug', 'summary', 'description'],
    defaultSort: { column: 'start_date', direction: 'desc' },
    slugColumn: 'slug',
    publishable: true,
    relations: [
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
      {
        table: 'project_taxonomy',
        localColumn: 'project_id',
        remoteColumn: 'term_id',
        inputKey: 'taxonomyTermIds',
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
    },
    arrayColumns: ['keywords', 'authors'],
    searchColumns: ['title', 'slug', 'venue', 'publisher', 'doi', 'abstract'],
    defaultSort: { column: 'start_date', direction: 'desc' },
    slugColumn: 'slug',
    publishable: true,
    relations: [
      {
        table: 'publication_taxonomy',
        localColumn: 'publication_id',
        remoteColumn: 'term_id',
        inputKey: 'taxonomyTermIds',
      },
    ],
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
    },
    searchColumns: ['name', 'description'],
    defaultSort: { column: 'display_order', direction: 'asc' },
    publishable: true,
    relations: [
      {
        table: 'skill_taxonomy',
        localColumn: 'skill_id',
        remoteColumn: 'term_id',
        inputKey: 'taxonomyTermIds',
      },
    ],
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
    },
    searchColumns: ['title', 'description'],
    defaultSort: { column: 'start_date', direction: 'desc' },
    publishable: true,
    relations: [
      {
        table: 'achievement_project',
        localColumn: 'achievement_id',
        remoteColumn: 'project_id',
        inputKey: 'relatedProjectIds',
      },
      {
        table: 'achievement_taxonomy',
        localColumn: 'achievement_id',
        remoteColumn: 'term_id',
        inputKey: 'taxonomyTermIds',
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
    },
    searchColumns: ['title', 'slug', 'excerpt', 'content_md'],
    defaultSort: { column: 'created_at', direction: 'desc' },
    slugColumn: 'slug',
    publishable: true,
    relations: [
      {
        table: 'article_taxonomy',
        localColumn: 'article_id',
        remoteColumn: 'term_id',
        inputKey: 'taxonomyTermIds',
      },
    ],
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
    },
    searchColumns: ['title', 'summary', 'category'],
    defaultSort: { column: 'start_date', direction: 'desc' },
    publishable: true,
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
    },
    searchColumns: ['title', 'slug', 'summary'],
    defaultSort: { column: 'display_order', direction: 'asc' },
    slugColumn: 'slug',
    publishable: true,
    relations: [
      {
        table: 'page_taxonomy',
        localColumn: 'page_id',
        remoteColumn: 'term_id',
        inputKey: 'taxonomyTermIds',
      },
    ],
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
  /**
   * The discovery layer (§17, §18, §26, §51). These three are managed like any other record:
   * the same list, form, revision history and audit trail, without a bespoke screen.
   */
  taxonomy_term: {
    table: 'taxonomy_term',
    label: 'Taxonomy term',
    columns: {
      kind: 'kind',
      name: 'name',
      slug: 'slug',
      description: 'description',
      parentId: 'parent_id',
      displayOrder: 'display_order',
      isFeatured: 'is_featured',
    },
    searchColumns: ['name', 'slug', 'description'],
    defaultSort: { column: 'display_order', direction: 'asc' },
    slugColumn: 'slug',
    publishable: false,
    softDelete: true,
  },
  redirect: {
    table: 'redirect',
    label: 'Redirect',
    columns: {
      fromPath: 'from_path',
      toPath: 'to_path',
      kind: 'kind',
      reason: 'reason',
      isActive: 'is_active',
    },
    searchColumns: ['from_path', 'to_path', 'reason'],
    defaultSort: { column: 'from_path', direction: 'asc' },
    publishable: false,
    softDelete: true,
  },
  seo_record: {
    table: 'seo_record',
    label: 'SEO record',
    columns: {
      path: 'path',
      title: 'title',
      description: 'description',
      ogTitle: 'og_title',
      ogDescription: 'og_description',
      ogMediaId: 'og_media_id',
      canonicalOverride: 'canonical_override',
      robotsPolicy: 'robots_policy',
    },
    searchColumns: ['path', 'title', 'description'],
    defaultSort: { column: 'path', direction: 'asc' },
    publishable: false,
    softDelete: true,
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
