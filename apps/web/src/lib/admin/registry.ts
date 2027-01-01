import type { ContentEntityKey } from '@portfolio/database';
import {
  achievementKindValues,
  documentKindValues,
  documentVisibilityValues,
  educationLevelValues,
  employmentTypeValues,
  navigationMenuValues,
  organizationKindValues,
  pageKindValues,
  redirectKindValues,
  pageSectionKindValues,
  publicationTypeValues,
  recordStatusValues,
  skillProficiencyValues,
  taxonomyKindValues,
  visibilityValues,
} from '@portfolio/domain';
import {
  achievementInputSchema,
  articleInputSchema,
  documentInputSchema,
  educationInputSchema,
  experienceInputSchema,
  navigationItemInputSchema,
  organizationInputSchema,
  pageInputSchema,
  pageSectionInputSchema,
  projectInputSchema,
  publicationInputSchema,
  redirectInputSchema,
  researchAreaInputSchema,
  researchProjectInputSchema,
  roleInputSchema,
  skillCategoryInputSchema,
  seoRecordInputSchema,
  skillInputSchema,
  taxonomyTermInputSchema,
  timelineEntryInputSchema,
} from '@portfolio/validation';
import type { ZodType } from 'zod';

/**
 * The admin UI's view of the CMS (§76, §77). The database registry says how a row is stored; this
 * one says how it is labelled and which control edits it. Both are declarative so a list page, a
 * form and the preview stay consistent without bespoke code per entity.
 */

export type FieldType =
  | 'text'
  | 'textarea'
  | 'markdown'
  | 'date'
  | 'number'
  | 'boolean'
  | 'select'
  | 'slug'
  | 'ref'
  | 'multi-ref'
  | 'tags';

export type ReferenceKind =
  | 'organization'
  | 'role'
  | 'skill'
  | 'skill_category'
  | 'research_area'
  | 'research_project'
  | 'publication'
  | 'project'
  | 'media'
  | 'person'
  | 'document'
  | 'taxonomy_term'
  | 'seo_media';

export interface FieldDescriptor {
  name: string;
  label: string;
  type: FieldType;
  required?: boolean;
  options?: readonly string[];
  ref?: ReferenceKind;
  help?: string;
  maxLength?: number;
}

export interface EntityUi {
  key: ContentEntityKey;
  label: string;
  plural: string;
  description: string;
  schema: ZodType;
  fields: FieldDescriptor[];
  listFields: string[];
  titleField: string;
  publishable: boolean;
  slugField?: string;
  parentEntity?: ContentEntityKey;
}

export function humanizeEnum(value: string): string {
  const lower = value.toLowerCase().replace(/_/g, ' ');
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

const periodFields: FieldDescriptor[] = [
  { name: 'startDate', label: 'Start date', type: 'date' },
  {
    name: 'endDate',
    label: 'End date',
    type: 'date',
    help: 'Leave empty while the record is current',
  },
  { name: 'isCurrent', label: 'Current', type: 'boolean' },
];

const lifecycleFields: FieldDescriptor[] = [
  { name: 'status', label: 'Record status', type: 'select', options: recordStatusValues },
  { name: 'displayOrder', label: 'Display order', type: 'number' },
  { name: 'visibility', label: 'Visibility', type: 'select', options: visibilityValues },
  { name: 'isFeatured', label: 'Featured', type: 'boolean' },
  { name: 'evidenceUrl', label: 'Evidence URL', type: 'text', maxLength: 2000 },
];

const timeAwareFields: FieldDescriptor[] = [...periodFields, ...lifecycleFields];

const organizationRef: FieldDescriptor = {
  name: 'organizationId',
  label: 'Organization',
  type: 'ref',
  ref: 'organization',
};

/** Tags and topics are the same register everywhere (§18); every content form offers them. */
const taxonomyField: FieldDescriptor = {
  name: 'taxonomyTermIds',
  label: 'Tags and topics',
  type: 'multi-ref',
  ref: 'taxonomy_term',
  help: 'Free-standing vocabulary: tags, topics, technologies, industries, categories',
};

const slugField: FieldDescriptor = {
  name: 'slug',
  label: 'Slug',
  type: 'slug',
  required: true,
  help: 'Lower-case words separated by hyphens',
};

export const entityUi: Record<ContentEntityKey, EntityUi> = {
  education: {
    key: 'education',
    label: 'Education record',
    plural: 'Education',
    description: 'Institutions, degrees and theses.',
    schema: educationInputSchema,
    titleField: 'degreeName',
    publishable: true,
    listFields: ['degreeName', 'fieldOfStudy', 'level', 'startDate', 'endDate', 'publishState'],
    fields: [
      { ...organizationRef, name: 'institutionId', label: 'Institution', required: true },
      { name: 'degreeName', label: 'Degree', type: 'text', required: true, maxLength: 300 },
      { name: 'fieldOfStudy', label: 'Field of study', type: 'text' },
      { name: 'level', label: 'Level', type: 'select', options: educationLevelValues },
      { name: 'thesisTitle', label: 'Thesis title', type: 'text' },
      { name: 'thesisUrl', label: 'Thesis URL', type: 'text' },
      { name: 'grade', label: 'Grade', type: 'text' },
      { name: 'locationText', label: 'Location', type: 'text' },
      { name: 'description', label: 'Description', type: 'textarea' },
      taxonomyField,
      ...timeAwareFields,
    ],
  },
  experience: {
    key: 'experience',
    label: 'Experience',
    plural: 'Experience',
    description: 'Positions held, linked to a role or written directly.',
    schema: experienceInputSchema,
    titleField: 'roleTitle',
    publishable: true,
    listFields: [
      'roleTitle',
      'organizationId',
      'employmentType',
      'startDate',
      'endDate',
      'publishState',
    ],
    fields: [
      { ...organizationRef, label: 'Employer' },
      {
        name: 'roleId',
        label: 'Role',
        type: 'ref',
        ref: 'role',
        help: 'Link a registered role, or leave empty and write the title below',
      },
      { name: 'roleTitle', label: 'Title', type: 'text', help: 'Used when no role is linked' },
      {
        name: 'employmentType',
        label: 'Employment type',
        type: 'select',
        options: employmentTypeValues,
      },
      { name: 'locationText', label: 'Location', type: 'text' },
      { name: 'description', label: 'Responsibilities', type: 'textarea' },
      { name: 'achievements', label: 'Achievements', type: 'textarea' },
      taxonomyField,
      ...timeAwareFields,
    ],
  },
  role: {
    key: 'role',
    label: 'Role',
    plural: 'Roles',
    description: 'Registered positions that one or more stints fill.',
    schema: roleInputSchema,
    titleField: 'title',
    publishable: true,
    listFields: ['title', 'organizationId', 'startDate', 'endDate', 'publishState'],
    fields: [
      { name: 'title', label: 'Title', type: 'text', required: true },
      organizationRef,
      { name: 'description', label: 'Description', type: 'textarea' },
      ...timeAwareFields,
    ],
  },
  research_project: {
    key: 'research_project',
    label: 'Research project',
    plural: 'Research',
    description: 'Questions, methods and outcomes.',
    schema: researchProjectInputSchema,
    titleField: 'title',
    publishable: true,
    slugField: 'slug',
    listFields: ['title', 'slug', 'startDate', 'endDate', 'publishState'],
    fields: [
      { name: 'title', label: 'Title', type: 'text', required: true },
      slugField,
      { name: 'summary', label: 'Summary', type: 'textarea' },
      { name: 'description', label: 'Description', type: 'markdown' },
      { name: 'researchQuestion', label: 'Research question', type: 'textarea' },
      { name: 'methodology', label: 'Methodology', type: 'textarea' },
      { name: 'outcome', label: 'Outcome', type: 'textarea' },
      organizationRef,
      {
        name: 'researchAreaIds',
        label: 'Research areas',
        type: 'multi-ref',
        ref: 'research_area',
      },
      taxonomyField,
      ...timeAwareFields,
    ],
  },
  project: {
    key: 'project',
    label: 'Project',
    plural: 'Projects',
    description: 'First-class projects with links, outcomes and related records.',
    schema: projectInputSchema,
    titleField: 'title',
    publishable: true,
    slugField: 'slug',
    listFields: ['title', 'slug', 'roleTitle', 'startDate', 'endDate', 'publishState'],
    fields: [
      { name: 'title', label: 'Title', type: 'text', required: true },
      slugField,
      { name: 'summary', label: 'Summary', type: 'textarea' },
      { name: 'description', label: 'Description', type: 'markdown' },
      { name: 'roleTitle', label: 'Your role', type: 'text' },
      { name: 'repositoryUrl', label: 'Repository URL', type: 'text' },
      { name: 'liveUrl', label: 'Live URL', type: 'text' },
      { name: 'outcome', label: 'Outcome', type: 'textarea' },
      { name: 'lessonsLearned', label: 'Lessons learned', type: 'textarea' },
      organizationRef,
      { name: 'skillIds', label: 'Skills', type: 'multi-ref', ref: 'skill' },
      { name: 'researchProjectIds', label: 'Research', type: 'multi-ref', ref: 'research_project' },
      { name: 'publicationIds', label: 'Publications', type: 'multi-ref', ref: 'publication' },
      taxonomyField,
      ...timeAwareFields,
    ],
  },
  publication: {
    key: 'publication',
    label: 'Publication',
    plural: 'Publications',
    description: 'Journal articles, papers, books and other scholarly output.',
    schema: publicationInputSchema,
    titleField: 'title',
    publishable: true,
    slugField: 'slug',
    listFields: ['title', 'publicationType', 'venue', 'startDate', 'publishState'],
    fields: [
      { name: 'title', label: 'Title', type: 'text', required: true },
      slugField,
      { name: 'publicationType', label: 'Type', type: 'select', options: publicationTypeValues },
      { name: 'venue', label: 'Venue', type: 'text' },
      { name: 'publisher', label: 'Publisher', type: 'text' },
      { name: 'doi', label: 'DOI', type: 'text', help: 'The verifiable identifier (§39)' },
      { name: 'abstract', label: 'Abstract', type: 'textarea' },
      { name: 'keywords', label: 'Keywords', type: 'tags' },
      { name: 'authors', label: 'Authors', type: 'tags' },
      { name: 'citationText', label: 'Citation', type: 'textarea' },
      { name: 'externalUrl', label: 'External URL', type: 'text' },
      { name: 'documentId', label: 'Document', type: 'ref', ref: 'document' },
      taxonomyField,
      ...timeAwareFields,
    ],
  },
  skill: {
    key: 'skill',
    label: 'Skill',
    plural: 'Skills',
    description: 'Structured skills, never a free-typed list.',
    schema: skillInputSchema,
    titleField: 'name',
    publishable: true,
    listFields: ['name', 'proficiency', 'categoryId', 'startDate', 'publishState'],
    fields: [
      { name: 'name', label: 'Skill', type: 'text', required: true },
      { name: 'categoryId', label: 'Category', type: 'ref', ref: 'skill_category' },
      {
        name: 'proficiency',
        label: 'Proficiency',
        type: 'select',
        options: skillProficiencyValues,
      },
      { name: 'description', label: 'Description', type: 'textarea' },
      { name: 'yearsUsed', label: 'Years used', type: 'number' },
      taxonomyField,
      ...timeAwareFields,
    ],
  },
  achievement: {
    key: 'achievement',
    label: 'Achievement',
    plural: 'Achievements',
    description: 'Awards, honours and milestones (D4: awards live here).',
    schema: achievementInputSchema,
    titleField: 'title',
    publishable: true,
    listFields: ['title', 'kind', 'organizationId', 'startDate', 'publishState'],
    fields: [
      { name: 'title', label: 'Title', type: 'text', required: true },
      { name: 'kind', label: 'Kind', type: 'select', options: achievementKindValues },
      organizationRef,
      { name: 'description', label: 'Description', type: 'textarea' },
      { name: 'locationText', label: 'Location', type: 'text' },
      { name: 'relatedProjectIds', label: 'Related projects', type: 'multi-ref', ref: 'project' },
      taxonomyField,
      ...timeAwareFields,
    ],
  },
  article: {
    key: 'article',
    label: 'Article',
    plural: 'Articles',
    description: 'Long-form writing with a real publishing lifecycle.',
    schema: articleInputSchema,
    titleField: 'title',
    publishable: true,
    slugField: 'slug',
    listFields: ['title', 'slug', 'startDate', 'readingMinutes', 'publishState'],
    fields: [
      { name: 'title', label: 'Title', type: 'text', required: true },
      slugField,
      { name: 'excerpt', label: 'Excerpt', type: 'textarea' },
      { name: 'contentMd', label: 'Content', type: 'markdown', help: 'Markdown' },
      { name: 'coverMediaId', label: 'Cover image', type: 'ref', ref: 'media' },
      { name: 'authorPersonId', label: 'Author', type: 'ref', ref: 'person' },
      { name: 'readingMinutes', label: 'Reading minutes', type: 'number' },
      ...periodFields,
      { name: 'displayOrder', label: 'Display order', type: 'number' },
      { name: 'visibility', label: 'Visibility', type: 'select', options: visibilityValues },
      { name: 'isFeatured', label: 'Featured', type: 'boolean' },
      { name: 'evidenceUrl', label: 'Evidence URL', type: 'text' },
      taxonomyField,
    ],
  },
  timeline_entry: {
    key: 'timeline_entry',
    label: 'Timeline entry',
    plural: 'Timeline',
    description: 'Milestones that are not already covered by another record.',
    schema: timelineEntryInputSchema,
    titleField: 'title',
    publishable: true,
    listFields: ['title', 'category', 'startDate', 'endDate', 'publishState'],
    fields: [
      { name: 'title', label: 'Title', type: 'text', required: true },
      { name: 'summary', label: 'Summary', type: 'textarea' },
      { name: 'category', label: 'Category', type: 'text' },
      organizationRef,
      ...timeAwareFields,
    ],
  },
  organization: {
    key: 'organization',
    label: 'Organization',
    plural: 'Organizations',
    description: 'Universities, employers and institutions referenced by other records.',
    schema: organizationInputSchema,
    titleField: 'name',
    publishable: false,
    slugField: 'slug',
    listFields: ['name', 'slug', 'kind'],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true },
      slugField,
      { name: 'kind', label: 'Kind', type: 'select', options: organizationKindValues },
      { name: 'url', label: 'Website', type: 'text' },
      { name: 'description', label: 'Description', type: 'textarea' },
      { name: 'locationText', label: 'Location', type: 'text' },
    ],
  },
  research_area: {
    key: 'research_area',
    label: 'Research area',
    plural: 'Research areas',
    description: 'Topics that research and projects are filed under.',
    schema: researchAreaInputSchema,
    titleField: 'name',
    publishable: false,
    slugField: 'slug',
    listFields: ['name', 'slug', 'displayOrder', 'visibility'],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true },
      slugField,
      { name: 'description', label: 'Description', type: 'textarea' },
      { name: 'displayOrder', label: 'Display order', type: 'number' },
      { name: 'visibility', label: 'Visibility', type: 'select', options: visibilityValues },
    ],
  },
  skill_category: {
    key: 'skill_category',
    label: 'Skill category',
    plural: 'Skill categories',
    description: 'Groups for the skills register.',
    schema: skillCategoryInputSchema,
    titleField: 'name',
    publishable: false,
    slugField: 'slug',
    listFields: ['name', 'slug', 'displayOrder'],
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true },
      slugField,
      { name: 'description', label: 'Description', type: 'textarea' },
      { name: 'displayOrder', label: 'Display order', type: 'number' },
    ],
  },
  page: {
    key: 'page',
    label: 'Page',
    plural: 'Pages',
    description: 'Homepage, About and additional pages with ordered sections.',
    schema: pageInputSchema,
    titleField: 'title',
    publishable: true,
    slugField: 'slug',
    listFields: ['title', 'kind', 'slug', 'publishState'],
    fields: [
      {
        name: 'kind',
        label: 'Kind',
        type: 'select',
        options: pageKindValues,
        help: 'Home and About are single pages',
      },
      { name: 'title', label: 'Title', type: 'text', required: true },
      slugField,
      { name: 'summary', label: 'Summary', type: 'textarea' },
      { name: 'heroHeading', label: 'Hero heading', type: 'text' },
      { name: 'heroSubheading', label: 'Hero subheading', type: 'textarea' },
      { name: 'heroMediaId', label: 'Hero image', type: 'ref', ref: 'media' },
      { name: 'heroCtaLabel', label: 'Call to action label', type: 'text' },
      { name: 'heroCtaDestination', label: 'Call to action destination', type: 'text' },
      { name: 'displayOrder', label: 'Display order', type: 'number' },
      taxonomyField,
    ],
  },
  page_section: {
    key: 'page_section',
    label: 'Section',
    plural: 'Sections',
    description: 'A block on a page: order, heading, content and visibility.',
    schema: pageSectionInputSchema,
    titleField: 'heading',
    publishable: false,
    parentEntity: 'page',
    listFields: ['kind', 'heading', 'displayOrder', 'isVisible'],
    fields: [
      { name: 'kind', label: 'Kind', type: 'select', options: pageSectionKindValues },
      { name: 'heading', label: 'Heading', type: 'text' },
      { name: 'bodyMd', label: 'Content', type: 'markdown' },
      { name: 'mediaId', label: 'Image', type: 'ref', ref: 'media' },
      { name: 'ctaLabel', label: 'Call to action label', type: 'text' },
      { name: 'ctaDestination', label: 'Call to action destination', type: 'text' },
      { name: 'limitCount', label: 'Items to show', type: 'number' },
      { name: 'isVisible', label: 'Visible', type: 'boolean' },
      { name: 'displayOrder', label: 'Display order', type: 'number' },
    ],
  },
  navigation_item: {
    key: 'navigation_item',
    label: 'Navigation item',
    plural: 'Navigation',
    description: 'Header and footer menus (§109, §110).',
    schema: navigationItemInputSchema,
    titleField: 'label',
    publishable: false,
    listFields: ['menu', 'label', 'destination', 'displayOrder', 'isVisible'],
    fields: [
      { name: 'menu', label: 'Menu', type: 'select', options: navigationMenuValues },
      { name: 'label', label: 'Label', type: 'text', required: true },
      {
        name: 'destination',
        label: 'Destination',
        type: 'text',
        required: true,
        help: 'A path such as /about or a full http(s) address',
      },
      { name: 'isExternal', label: 'External', type: 'boolean' },
      { name: 'opensInNewTab', label: 'Open in a new tab', type: 'boolean' },
      { name: 'isVisible', label: 'Visible', type: 'boolean' },
      { name: 'displayOrder', label: 'Display order', type: 'number' },
    ],
  },
  document: {
    key: 'document',
    label: 'Document',
    plural: 'Documents',
    description: 'CVs, certificates and reports, public, private or admin-only.',
    schema: documentInputSchema,
    titleField: 'title',
    publishable: false,
    listFields: ['title', 'documentKind', 'visibility', 'issuedOn'],
    fields: [
      { name: 'title', label: 'Title', type: 'text', required: true },
      { name: 'documentKind', label: 'Kind', type: 'select', options: documentKindValues },
      { name: 'mediaAssetId', label: 'File', type: 'ref', ref: 'media', required: true },
      {
        name: 'visibility',
        label: 'Visibility',
        type: 'select',
        options: documentVisibilityValues,
      },
      { name: 'description', label: 'Description', type: 'textarea' },
      { name: 'issuedOn', label: 'Issued on', type: 'date' },
    ],
  },
  taxonomy_term: {
    key: 'taxonomy_term',
    label: 'Taxonomy term',
    plural: 'Taxonomy',
    description: 'Tags, topics, technologies, industries and categories (§18).',
    schema: taxonomyTermInputSchema,
    titleField: 'name',
    publishable: false,
    slugField: 'slug',
    listFields: ['kind', 'name', 'slug', 'displayOrder', 'isFeatured'],
    fields: [
      {
        name: 'kind',
        label: 'Vocabulary',
        type: 'select',
        required: true,
        options: taxonomyKindValues,
        help: 'Each vocabulary has its own slug namespace',
      },
      { name: 'name', label: 'Name', type: 'text', required: true, maxLength: 160 },
      slugField,
      { name: 'description', label: 'Description', type: 'textarea', maxLength: 2000 },
      {
        name: 'parentId',
        label: 'Parent term',
        type: 'ref',
        ref: 'taxonomy_term',
        help: 'Optional: build a hierarchy such as Machine learning → Retrieval',
      },
      { name: 'displayOrder', label: 'Display order', type: 'number' },
      { name: 'isFeatured', label: 'Featured', type: 'boolean' },
    ],
  },
  redirect: {
    key: 'redirect',
    label: 'Redirect',
    plural: 'Redirects',
    description: 'Every moved URL keeps working (§51).',
    schema: redirectInputSchema,
    titleField: 'fromPath',
    publishable: false,
    listFields: ['fromPath', 'toPath', 'kind', 'isActive', 'hitCount', 'lastHitAt'],
    fields: [
      {
        name: 'fromPath',
        label: 'From path',
        type: 'text',
        required: true,
        help: 'The old address, for example /articles',
      },
      {
        name: 'toPath',
        label: 'To path',
        type: 'text',
        required: true,
        help: 'A site path such as /writing, or a full https address',
      },
      { name: 'kind', label: 'Kind', type: 'select', options: redirectKindValues },
      { name: 'reason', label: 'Reason', type: 'text', maxLength: 500 },
      { name: 'isActive', label: 'Active', type: 'boolean' },
    ],
  },
  seo_record: {
    key: 'seo_record',
    label: 'SEO record',
    plural: 'SEO and indexing',
    description: 'Per-page titles, descriptions, share images and robots rules (§26, §89).',
    schema: seoRecordInputSchema,
    titleField: 'path',
    publishable: false,
    listFields: ['path', 'title', 'robotsPolicy', 'canonicalOverride'],
    fields: [
      {
        name: 'path',
        label: 'Path',
        type: 'text',
        required: true,
        help: 'The public path this record governs, for example /about',
      },
      { name: 'title', label: 'Title', type: 'text', maxLength: 200 },
      { name: 'description', label: 'Description', type: 'textarea', maxLength: 400 },
      { name: 'ogTitle', label: 'Share title', type: 'text', maxLength: 200 },
      { name: 'ogDescription', label: 'Share description', type: 'textarea', maxLength: 400 },
      { name: 'ogMediaId', label: 'Share image', type: 'ref', ref: 'media' },
      {
        name: 'canonicalOverride',
        label: 'Canonical URL',
        type: 'text',
        help: 'Only when the canonical address is not this page',
      },
      {
        name: 'robotsPolicy',
        label: 'Robots',
        type: 'select',
        options: ['NOINDEX'],
        help: 'Leave empty to allow indexing; choose NOINDEX to exclude just this page',
      },
    ],
  },
};

export const contentMenuGroups: { label: string; entities: ContentEntityKey[] }[] = [
  {
    label: 'Content',
    entities: [
      'page',
      'article',
      'project',
      'research_project',
      'publication',
      'experience',
      'role',
      'education',
      'skill',
      'achievement',
      'timeline_entry',
    ],
  },
  { label: 'Registers', entities: ['organization', 'research_area', 'skill_category'] },
  { label: 'Discovery', entities: ['taxonomy_term', 'redirect', 'seo_record'] },
];

export function entityLabel(key: string): string {
  return (entityUi as Record<string, EntityUi | undefined>)[key]?.label ?? key;
}

export function formatFieldValue(field: FieldDescriptor, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (field.type === 'boolean') return value ? 'Yes' : 'No';
  if (field.type === 'tags') return Array.isArray(value) ? value.join(', ') : String(value);
  if (field.type === 'select') return humanizeEnum(String(value));
  return String(value);
}
