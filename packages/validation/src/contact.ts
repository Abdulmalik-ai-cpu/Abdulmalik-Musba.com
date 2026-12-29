import {
  contactStatusValues,
  integrationKindValues,
} from '@portfolio/domain';
import { z } from 'zod';
import { nonEmptyTextSchema } from './primitives';

/** The public contact form (§43). Bounded before any database work. */
export const contactSubmissionSchema = z.object({
  name: nonEmptyTextSchema(100),
  email: z.email().max(320).transform((value) => value.toLowerCase()),
  subject: nonEmptyTextSchema(200),
  message: z.string().trim().min(20, 'Please write at least 20 characters').max(5000),
  // A hidden field. A real visitor leaves it empty; a bot usually fills every input it finds.
  website: z.string().max(200).optional(),
  // Milliseconds since the form opened; the server rejects submissions that arrive too fast.
  startedAt: z.coerce.number().int().nonnegative().optional(),
  turnstileToken: z.string().max(4000).optional(),
  sourcePath: z
    .string()
    .trim()
    .max(500)
    .refine((value) => value.startsWith('/') && !value.startsWith('//'), 'Invalid path')
    .optional(),
});

export type ContactSubmission = z.infer<typeof contactSubmissionSchema>;

export const contactStatusUpdateSchema = z.object({
  status: z.enum(contactStatusValues),
});

export const contactListQuerySchema = z.object({
  status: z.enum(contactStatusValues).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});

export const integrationToggleSchema = z.object({
  isEnabled: z.boolean(),
});

export const integrationKindSchema = z.enum(integrationKindValues);

/** The public analytics beacon sends a pathname only; query strings are deliberately excluded. */
export const analyticsEventSchema = z.object({
  path: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .refine(
      (value) =>
        value.startsWith('/') && !value.startsWith('//') && !value.includes('?') && !value.includes('#'),
      'Invalid path',
    ),
  referrer: z.string().trim().max(2000).optional(),
});

export type AnalyticsEventInput = z.infer<typeof analyticsEventSchema>;
