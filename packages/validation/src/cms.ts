import {
  navigationMenuValues,
  pageKindValues,
  pageSectionKindValues,
  robotsPolicyValues,
  siteSectionValues,
  visibilityValues,
} from '@portfolio/domain';
import { z } from 'zod';
import {
  isoDateTimeSchema,
  nonEmptyTextSchema,
  optionalEmailSchema,
  optionalTextSchema,
  slugSchema,
} from './primitives';

/** A destination is either a site path or an absolute http(s) URL (§109). */
export const destinationSchema = z
  .string()
  .trim()
  .min(1)
  .max(2000)
  .refine(
    (value) =>
      (!value.startsWith('//') &&
        !/%5c|%2f/i.test(value) &&
        /^\/[A-Za-z0-9._~!$&'()*+,;=:@%/-]*$/.test(value)) ||
      (/^https?:\/\/[^\s\\]+$/.test(value) && !/%5c|%2f/i.test(value)),
    'Use a path beginning with "/" or an http(s) URL',
  );

const nullableDestination = z
  .preprocess(
    (value) =>
      value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value,
    destinationSchema.optional(),
  )
  .transform((value) => value ?? null);

const uuid = z.uuid();
const nullableUuid = z.uuid().nullable().default(null);
const displayOrder = z.number().int().min(0).max(10_000).default(0);

/* ------------------------------------------------------------------------- pages (§21, §108) */

export const pageInputSchema = z.object({
  kind: z.enum(pageKindValues).default('CUSTOM'),
  title: nonEmptyTextSchema(200),
  slug: slugSchema,
  summary: optionalTextSchema(2000),
  heroHeading: optionalTextSchema(300),
  heroSubheading: optionalTextSchema(500),
  heroMediaId: nullableUuid,
  heroCtaLabel: optionalTextSchema(120),
  heroCtaDestination: nullableDestination,
  displayOrder,
  seoTitle: optionalTextSchema(200),
  seoDescription: optionalTextSchema(400),
  robotsPolicy: z.enum(robotsPolicyValues).default('INDEX'),
  taxonomyTermIds: z.array(uuid).default([]),
});

export const pageSectionInputSchema = z.object({
  kind: z.enum(pageSectionKindValues).default('CUSTOM'),
  heading: optionalTextSchema(300),
  bodyMd: optionalTextSchema(20_000),
  mediaId: nullableUuid,
  ctaLabel: optionalTextSchema(120),
  ctaDestination: nullableDestination,
  limitCount: z.number().int().min(1).max(24).nullable().default(null),
  isVisible: z.boolean().default(true),
  displayOrder,
});

/* -------------------------------------------------------------------- navigation (§109, §110) */

export const navigationItemInputSchema = z
  .object({
    menu: z.enum(navigationMenuValues).default('PRIMARY'),
    label: nonEmptyTextSchema(80),
    destination: destinationSchema,
    isExternal: z.boolean().default(false),
    isVisible: z.boolean().default(true),
    opensInNewTab: z.boolean().default(false),
    displayOrder,
  })
  .superRefine((value, ctx) => {
    const looksExternal = /^https?:\/\//.test(value.destination);
    if (value.isExternal && !looksExternal) {
      ctx.addIssue({
        code: 'custom',
        path: ['destination'],
        message: 'An external item needs an http(s) URL',
      });
    }
    if (!value.isExternal && looksExternal) {
      ctx.addIssue({
        code: 'custom',
        path: ['destination'],
        message: 'An internal item needs a path beginning with "/"',
      });
    }
  });

export const reorderSchema = z.object({
  ids: z.array(uuid).min(1).max(300),
});

/* ---------------------------------------------------------------- settings and section flags */

const nullableMediaId = nullableUuid;

export const siteSettingInputSchema = z.object({
  siteName: optionalTextSchema(200),
  tagline: optionalTextSchema(300),
  description: optionalTextSchema(2000),
  contactEmail: optionalEmailSchema,
  logoMediaId: nullableMediaId,
  faviconMediaId: nullableMediaId,
  shareMediaId: nullableMediaId,
  copyrightText: optionalTextSchema(300),
  footerNote: optionalTextSchema(500),
  robotsPolicy: z.enum(robotsPolicyValues).default('INDEX'),
  maintenanceMode: z.boolean().default(false),
  maintenanceMessage: optionalTextSchema(1000),
  themeAccent: z
    .preprocess(
      (value) =>
        value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value,
      z
        .string()
        .regex(/^#[0-9A-Fa-f]{6}$/, 'Use a six-digit hex colour such as #780AFA')
        .optional(),
    )
    .transform((value) => value ?? null),
});

export const sectionSettingListSchema = z.object({
  sections: z
    .array(
      z.object({
        section: z.enum(siteSectionValues),
        isEnabled: z.boolean(),
        displayOrder: z.number().int().min(0).max(10_000),
      }),
    )
    .max(siteSectionValues.length),
});

/* -------------------------------------------------------- permanent links (§50, §51) */

const sitePathSchema = z
  .string()
  .trim()
  .min(1)
  .max(2000)
  .regex(
    /^\/[A-Za-z0-9._~!$&'()*+,;=:@%/-]*$/,
    'Use a path beginning with "/" and without a query or fragment',
  )
  .refine((value) => value !== '/', 'The home page cannot be redirected');

export const redirectInputSchema = z.object({
  fromPath: sitePathSchema,
  toPath: destinationSchema,
  note: optionalTextSchema(500),
});

export const redirectUpdateSchema = z
  .object({
    toPath: destinationSchema.optional(),
    note: optionalTextSchema(500).optional(),
    isActive: z.boolean().optional(),
  })
  .refine(
    (value) => value.toPath !== undefined || value.note !== undefined || value.isActive !== undefined,
    { message: 'Nothing to change' },
  );

/* ------------------------------------------------------------- publishing actions (§13, §85) */

export const publishActionValues = [
  'publish',
  'unpublish',
  'schedule',
  'archive',
  'restore',
  'review',
  'draft',
] as const;
export type PublishAction = (typeof publishActionValues)[number];

export const publishActionSchema = z
  .object({
    action: z.enum(publishActionValues),
    scheduledFor: isoDateTimeSchema.nullable().default(null),
    summary: optionalTextSchema(2000),
  })
  .superRefine((value, ctx) => {
    if (value.action === 'schedule' && value.scheduledFor === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['scheduledFor'],
        message: 'Scheduling needs a moment',
      });
    }
  });

export const revisionRestoreSchema = z.object({
  version: z.number().int().min(1),
});

export const duplicateSchema = z.object({
  slug: slugSchema.optional(),
});

/* ------------------------------------------------------------------ media library (§15, §16) */

export const mediaMetadataSchema = z.object({
  title: optionalTextSchema(200),
  altText: optionalTextSchema(500),
  caption: optionalTextSchema(1000),
  description: optionalTextSchema(5000),
  visibility: z.enum(visibilityValues).default('PRIVATE'),
});

export const mediaListQuerySchema = z.object({
  search: z.string().trim().max(200).optional(),
  kind: z.enum(['IMAGE', 'VIDEO', 'AUDIO', 'DOCUMENT', 'ARCHIVE', 'OTHER']).optional(),
  visibility: z.enum(visibilityValues).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(24),
});

export const contentListQuerySchema = z.object({
  search: z.string().trim().max(200).optional(),
  publishState: z
    .enum(['DRAFT', 'IN_REVIEW', 'SCHEDULED', 'PUBLISHED', 'UNPUBLISHED', 'ARCHIVED'])
    .optional(),
  sort: z.string().trim().max(40).optional(),
  direction: z.enum(['asc', 'desc']).default('asc'),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
