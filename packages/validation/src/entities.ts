import {
  achievementKindValues,
  documentKindValues,
  documentVisibilityValues,
  educationLevelValues,
  employmentTypeValues,
  externalLinkKindValues,
  externalProfileKindValues,
  languageProficiencyValues,
  mediaKindValues,
  organizationKindValues,
  publicationTypeValues,
  robotsPolicyValues,
  skillProficiencyValues,
  taxonomyVocabularyValues,
} from '@portfolio/domain';
import { z } from 'zod';
import {
  httpUrlSchema,
  mimeTypeSchema,
  nonEmptyTextSchema,
  optionalEmailSchema,
  optionalHttpUrlSchema,
  optionalIsoDateSchema,
  optionalTextSchema,
  slugSchema,
  storagePathSchema,
} from './primitives';
import {
  recordStatusSchema,
  timeAwareShape,
  visibilitySchema,
  withTimePeriodRules,
} from './time-aware';

// Declared outside the entity literals so overriding the defaults never shadows a spread key.
/** Per-record SEO metadata, shared by every publishable entity (§26, §89). */
export const seoShape = {
  seoTitle: optionalTextSchema(200),
  seoDescription: optionalTextSchema(400),
  robotsPolicy: z.enum(robotsPolicyValues).default('INDEX'),
};

/** The shared taxonomy register's terms assigned to a record (§18). */
export const taxonomyAssignmentShape = {
  taxonomyTermIds: z.array(z.uuid()).default([]),
};

const ongoingFields = {
  ...timeAwareShape,
  isCurrent: z.boolean().default(true),
  status: recordStatusSchema.default('ONGOING'),
};

/* ------------------------------------------------------------------ identity (§8) */

export const personInputSchema = z.object({
  fullName: nonEmptyTextSchema(200),
  displayName: optionalTextSchema(200),
  professionalTitle: optionalTextSchema(200),
  shortIntro: optionalTextSchema(2000),
  contactEmail: optionalEmailSchema,
  locationText: optionalTextSchema(200),
  nationalityText: optionalTextSchema(120),
  pronouns: optionalTextSchema(60),
  profileMediaId: z.uuid().nullable().default(null),
});

export const biographyInputSchema = z.object({
  kind: z.enum(['SHORT', 'LONG']),
  contentMd: nonEmptyTextSchema(50_000),
  changeSummary: optionalTextSchema(500),
});

export const personLanguageInputSchema = z.object({
  languageCode: z
    .string()
    .trim()
    .regex(
      /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/,
      'Use a BCP 47 language code such as "en" or "en-GB"',
    ),
  label: optionalTextSchema(120),
  proficiency: z.enum(languageProficiencyValues).default('PROFESSIONAL'),
  displayOrder: z.number().int().min(0).default(0),
});

export const externalProfileInputSchema = z.object({
  kind: z.enum(externalProfileKindValues),
  url: httpUrlSchema,
  label: optionalTextSchema(200),
  handle: optionalTextSchema(200),
  isPrimary: z.boolean().default(false),
  displayOrder: z.number().int().min(0).default(0),
  visibility: visibilitySchema.default('PUBLIC'),
});

/* ------------------------------------------------------------------ registers */

export const organizationInputSchema = z.object({
  name: nonEmptyTextSchema(300),
  slug: slugSchema,
  kind: z.enum(organizationKindValues).default('OTHER'),
  url: optionalHttpUrlSchema,
  description: optionalTextSchema(5000),
  locationText: optionalTextSchema(200),
});

export const researchAreaInputSchema = z.object({
  name: nonEmptyTextSchema(200),
  slug: slugSchema,
  description: optionalTextSchema(5000),
  displayOrder: z.number().int().min(0).default(0),
  visibility: visibilitySchema.default('PUBLIC'),
});

export const skillCategoryInputSchema = z.object({
  name: nonEmptyTextSchema(200),
  slug: slugSchema,
  description: optionalTextSchema(2000),
  displayOrder: z.number().int().min(0).default(0),
});

/** One register for categories, tags, topics, technologies, industries and content types (§18). */
export const taxonomyTermInputSchema = z.object({
  vocabulary: z.enum(taxonomyVocabularyValues),
  name: nonEmptyTextSchema(200),
  slug: slugSchema,
  description: optionalTextSchema(5000),
  displayOrder: z.number().int().min(0).default(0),
  visibility: visibilitySchema.default('PUBLIC'),
});

/* ------------------------------------------------------------------ time-aware content (§7) */

export const educationInputSchema = withTimePeriodRules(
  z.object({
    institutionId: z.uuid(),
    degreeName: nonEmptyTextSchema(300),
    fieldOfStudy: optionalTextSchema(300),
    level: z.enum(educationLevelValues).nullable().default(null),
    thesisTitle: optionalTextSchema(500),
    thesisUrl: optionalHttpUrlSchema,
    grade: optionalTextSchema(120),
    description: optionalTextSchema(10_000),
    locationText: optionalTextSchema(200),
    ...ongoingFields,
    ...seoShape,
    ...taxonomyAssignmentShape,
  }),
  { requireStartDate: true },
);

/**
 * A role is the position, independent of the contract that filled it: it can outlive one stint
 * and be shared by several. The §7 field set applies in full (§7, §19).
 */
export const roleInputSchema = withTimePeriodRules(
  z.object({
    title: nonEmptyTextSchema(300),
    organizationId: z.uuid().nullable().default(null),
    description: optionalTextSchema(10_000),
    ...ongoingFields,
    ...seoShape,
    ...taxonomyAssignmentShape,
  }),
  { requireStartDate: true },
);

/** A stint names its own title or links a registered role; never both, never neither. */
export const experienceInputSchema = withTimePeriodRules(
  z.object({
    organizationId: z.uuid(),
    roleId: z.uuid().nullable().default(null),
    roleTitle: optionalTextSchema(300),
    employmentType: z.enum(employmentTypeValues).default('OTHER'),
    locationText: optionalTextSchema(200),
    description: optionalTextSchema(10_000),
    achievements: optionalTextSchema(10_000),
    ...ongoingFields,
    ...seoShape,
    ...taxonomyAssignmentShape,
  }),
  { requireStartDate: true },
).superRefine((value, ctx) => {
  if ((value.roleId === null) === (value.roleTitle === null)) {
    ctx.addIssue({
      code: 'custom',
      path: ['roleTitle'],
      message: 'Link a registered role or write the title, not both',
    });
  }
});

export const researchProjectInputSchema = withTimePeriodRules(
  z.object({
    title: nonEmptyTextSchema(300),
    slug: slugSchema,
    summary: optionalTextSchema(1000),
    description: optionalTextSchema(20_000),
    researchQuestion: optionalTextSchema(5000),
    methodology: optionalTextSchema(5000),
    outcome: optionalTextSchema(5000),
    organizationId: z.uuid().nullable().default(null),
    researchAreaIds: z.array(z.uuid()).default([]),
    ...ongoingFields,
    ...seoShape,
    ...taxonomyAssignmentShape,
  }),
);

export const projectInputSchema = withTimePeriodRules(
  z.object({
    title: nonEmptyTextSchema(300),
    slug: slugSchema,
    summary: optionalTextSchema(1000),
    description: optionalTextSchema(20_000),
    roleTitle: optionalTextSchema(300),
    repositoryUrl: optionalHttpUrlSchema,
    liveUrl: optionalHttpUrlSchema,
    outcome: optionalTextSchema(5000),
    lessonsLearned: optionalTextSchema(5000),
    organizationId: z.uuid().nullable().default(null),
    skillIds: z.array(z.uuid()).default([]),
    researchProjectIds: z.array(z.uuid()).default([]),
    publicationIds: z.array(z.uuid()).default([]),
    ...ongoingFields,
    ...seoShape,
    ...taxonomyAssignmentShape,
  }),
);

export const publicationInputSchema = withTimePeriodRules(
  z.object({
    title: nonEmptyTextSchema(500),
    slug: slugSchema,
    publicationType: z.enum(publicationTypeValues).default('OTHER'),
    venue: optionalTextSchema(300),
    publisher: optionalTextSchema(300),
    doi: optionalTextSchema(300),
    abstract: optionalTextSchema(20_000),
    keywords: z.array(nonEmptyTextSchema(80)).default([]),
    authors: z.array(nonEmptyTextSchema(200)).default([]),
    citationText: optionalTextSchema(2000),
    externalUrl: optionalHttpUrlSchema,
    documentId: z.uuid().nullable().default(null),
    ...timeAwareShape,
    ...seoShape,
    ...taxonomyAssignmentShape,
  }),
  { requireStartDate: true },
);

export const skillInputSchema = withTimePeriodRules(
  z.object({
    name: nonEmptyTextSchema(200),
    categoryId: z.uuid().nullable().default(null),
    proficiency: z.enum(skillProficiencyValues).default('INTERMEDIATE'),
    description: optionalTextSchema(2000),
    yearsUsed: z.number().int().min(0).max(80).nullable().default(null),
    ...ongoingFields,
    ...seoShape,
    ...taxonomyAssignmentShape,
  }),
);

export const achievementInputSchema = withTimePeriodRules(
  z.object({
    title: nonEmptyTextSchema(300),
    kind: z.enum(achievementKindValues).default('AWARD'),
    organizationId: z.uuid().nullable().default(null),
    description: optionalTextSchema(10_000),
    locationText: optionalTextSchema(200),
    relatedProjectIds: z.array(z.uuid()).default([]),
    ...timeAwareShape,
    ...seoShape,
    ...taxonomyAssignmentShape,
  }),
  { requireStartDate: true },
);

export const timelineEntryInputSchema = withTimePeriodRules(
  z.object({
    title: nonEmptyTextSchema(300),
    summary: optionalTextSchema(2000),
    category: optionalTextSchema(120),
    organizationId: z.uuid().nullable().default(null),
    ...timeAwareShape,
    ...seoShape,
    ...taxonomyAssignmentShape,
  }),
  { requireStartDate: true },
);

/**
 * Articles keep the §7 date fields but publish through the shared lifecycle (§13), which the
 * CMS controls with explicit actions rather than a status field in the form.
 */
export const articleInputSchema = z
  .object({
    title: nonEmptyTextSchema(300),
    slug: slugSchema,
    excerpt: optionalTextSchema(1000),
    contentMd: z.string().max(200_000).default(''),
    coverMediaId: z.uuid().nullable().default(null),
    authorPersonId: z.uuid().nullable().default(null),
    readingMinutes: z.number().int().min(0).max(600).nullable().default(null),
    startDate: optionalIsoDateSchema,
    endDate: optionalIsoDateSchema,
    isCurrent: z.boolean().default(false),
    displayOrder: z.number().int().min(0).default(0),
    visibility: visibilitySchema.default('PRIVATE'),
    isFeatured: z.boolean().default(false),
    evidenceUrl: optionalHttpUrlSchema,
    ...seoShape,
    ...taxonomyAssignmentShape,
  })
  .superRefine((value, ctx) => {
    if (value.endDate !== null && value.startDate !== null && value.endDate < value.startDate) {
      ctx.addIssue({
        code: 'custom',
        path: ['endDate'],
        message: 'endDate must not be before startDate',
      });
    }
    if (value.isCurrent && value.endDate !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['endDate'],
        message: 'a current record must not have an endDate',
      });
    }
    if (value.isCurrent && value.endDate !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['endDate'],
        message: 'a current record must not have an endDate',
      });
    }
  });

/* ------------------------------------------------------------------ media and documents */

export const mediaAssetInputSchema = z.object({
  title: optionalTextSchema(200),
  storageBucket: nonEmptyTextSchema(100),
  storagePath: storagePathSchema,
  fileName: nonEmptyTextSchema(255),
  mimeType: mimeTypeSchema,
  byteSize: z.number().int().positive(),
  mediaKind: z.enum(mediaKindValues).default('IMAGE'),
  altText: optionalTextSchema(500),
  caption: optionalTextSchema(1000),
  description: optionalTextSchema(5000),
  width: z.number().int().positive().nullable().default(null),
  height: z.number().int().positive().nullable().default(null),
  checksumSha256: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .nullable()
    .default(null),
  visibility: visibilitySchema.default('PRIVATE'),
});

export const documentInputSchema = z.object({
  title: nonEmptyTextSchema(300),
  documentKind: z.enum(documentKindValues).default('OTHER'),
  mediaAssetId: z.uuid(),
  visibility: z.enum(documentVisibilityValues).default('PRIVATE'),
  description: optionalTextSchema(5000),
  issuedOn: optionalIsoDateSchema,
});

/* ------------------------------------------------------------------ links (§39) */

const ownerKeys = [
  'personId',
  'organizationId',
  'educationId',
  'experienceId',
  'researchProjectId',
  'projectId',
  'publicationId',
  'achievementId',
  'articleId',
  'skillId',
  'timelineEntryId',
] as const;

const ownerShape = {
  personId: z.uuid().optional(),
  organizationId: z.uuid().optional(),
  educationId: z.uuid().optional(),
  experienceId: z.uuid().optional(),
  researchProjectId: z.uuid().optional(),
  projectId: z.uuid().optional(),
  publicationId: z.uuid().optional(),
  achievementId: z.uuid().optional(),
  articleId: z.uuid().optional(),
  skillId: z.uuid().optional(),
  timelineEntryId: z.uuid().optional(),
};

function exactlyOneOwner(value: Record<string, unknown>): boolean {
  return ownerKeys.filter((key) => value[key] !== undefined).length === 1;
}

export const externalLinkInputSchema = z
  .object({
    url: httpUrlSchema,
    kind: z.enum(externalLinkKindValues).default('OTHER'),
    label: optionalTextSchema(300),
    displayOrder: z.number().int().min(0).default(0),
    ...ownerShape,
  })
  .refine(exactlyOneOwner, { message: 'An external link belongs to exactly one record' });

export const mediaLinkInputSchema = z
  .object({
    mediaAssetId: z.uuid(),
    role: z.enum(['COVER', 'GALLERY', 'ATTACHMENT', 'ICON']).default('GALLERY'),
    displayOrder: z.number().int().min(0).default(0),
    ...ownerShape,
  })
  .refine(exactlyOneOwner, { message: 'A media link belongs to exactly one record' });
