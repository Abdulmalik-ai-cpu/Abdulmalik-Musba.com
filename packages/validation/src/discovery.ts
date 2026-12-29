import {
  normalisePath,
  redirectKindValues,
  robotsPolicyValues,
  taxonomyKindValues,
} from '@portfolio/domain';
import { z } from 'zod';
import {
  httpUrlSchema,
  nonEmptyTextSchema,
  optionalHttpUrlSchema,
  optionalTextSchema,
  slugSchema,
} from './primitives';

/**
 * Input rules for the discovery layer (§17, §18, §26, §51). Paths are normalised through the
 * domain helper, so the redirect ledger and the SEO overrides cannot disagree about "/About/".
 */
const sitePathSchema = z
  .string()
  .trim()
  .min(1, 'Required')
  .max(300)
  .regex(/^\/[a-z0-9/_-]*$/, 'Use a lower-case path beginning with /')
  .transform(normalisePath);

const emptyToNull = (value: unknown): unknown =>
  value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value;

const optionalRobotsSchema = z
  .preprocess(emptyToNull, z.enum(robotsPolicyValues).optional())
  .transform((value) => value ?? null);

export const taxonomyTermInputSchema = z.object({
  kind: z.enum(taxonomyKindValues),
  name: nonEmptyTextSchema(160),
  slug: slugSchema,
  description: optionalTextSchema(2000),
  parentId: z.uuid().nullable().default(null),
  displayOrder: z.number().int().min(0).default(0),
  isFeatured: z.boolean().default(false),
});

export const redirectInputSchema = z
  .object({
    fromPath: sitePathSchema,
    toPath: z.union([sitePathSchema, httpUrlSchema]),
    kind: z.enum(redirectKindValues).default('PERMANENT'),
    reason: optionalTextSchema(500),
    isActive: z.boolean().default(true),
  })
  .refine((value) => value.fromPath !== value.toPath, {
    message: 'A page cannot redirect to itself',
    path: ['toPath'],
  });

export const seoRecordInputSchema = z.object({
  path: sitePathSchema,
  title: optionalTextSchema(200),
  description: optionalTextSchema(400),
  ogTitle: optionalTextSchema(200),
  ogDescription: optionalTextSchema(400),
  ogMediaId: z.uuid().nullable().default(null),
  canonicalOverride: optionalHttpUrlSchema,
  robotsPolicy: optionalRobotsSchema,
});
