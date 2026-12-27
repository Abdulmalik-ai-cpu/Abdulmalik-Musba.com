import {
  articleStatusValues,
  recordStatusValues,
  validateTimePeriod,
  visibilityValues,
  type RecordStatus,
} from '@portfolio/domain';
import { z } from 'zod';
import { optionalHttpUrlSchema, optionalIsoDateSchema } from './primitives';

export const visibilitySchema = z.enum(visibilityValues);
export const recordStatusSchema = z.enum(recordStatusValues);
export const articleStatusSchema = z.enum(articleStatusValues);

/** The §7 field set shared by every durable record, with the same rules as the database. */
export const timeAwareShape = {
  startDate: optionalIsoDateSchema,
  endDate: optionalIsoDateSchema,
  isCurrent: z.boolean().default(false),
  status: recordStatusSchema.default('COMPLETED'),
  displayOrder: z.number().int().min(0).max(1_000_000).default(0),
  visibility: visibilitySchema.default('PRIVATE'),
  isFeatured: z.boolean().default(false),
  evidenceUrl: optionalHttpUrlSchema,
};

type TimeAwareInput = {
  startDate: string | null;
  endDate: string | null;
  isCurrent: boolean;
  status: RecordStatus;
};

/**
 * Applies the period invariants to any schema built from `timeAwareShape`, so the admin UI
 * reports the same rules the database enforces (§103: one representation of an entity).
 */
export function withTimePeriodRules<T extends z.ZodType>(
  schema: T,
  options: { requireStartDate?: boolean } = {},
) {
  return schema.superRefine((value, ctx) => {
    const record = value as TimeAwareInput;

    if (options.requireStartDate && record.startDate === null) {
      ctx.addIssue({ code: 'custom', path: ['startDate'], message: 'Start date is required' });
    }

    const result = validateTimePeriod(record);
    for (const message of result.errors) {
      ctx.addIssue({
        code: 'custom',
        message,
        path: message.includes('endDate') ? ['endDate'] : ['isCurrent'],
      });
    }
  });
}
