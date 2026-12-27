import { z } from 'zod';

/** Admin forms send empty strings for cleared fields; the domain uses null. */
const emptyToUndefined = (value: unknown): unknown =>
  value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value;

export const nonEmptyTextSchema = (max: number) => z.string().trim().min(1, 'Required').max(max);

export const optionalTextSchema = (max: number) =>
  z
    .preprocess(emptyToUndefined, z.string().trim().max(max).optional())
    .transform((value) => value ?? null);

/** YYYY-MM-DD and a real calendar date; the database stores dates without time zones. */
export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected a date in YYYY-MM-DD form')
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, 'Not a valid calendar date');

export const optionalIsoDateSchema = z
  .preprocess(emptyToUndefined, isoDateSchema.optional())
  .transform((value) => value ?? null);

export const httpUrlSchema = z
  .string()
  .trim()
  .regex(/^https?:\/\/[^\s]+$/, 'Expected an http(s) URL');

export const optionalHttpUrlSchema = z
  .preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .regex(/^https?:\/\/[^\s]+$/, 'Expected an http(s) URL')
      .optional(),
  )
  .transform((value) => value ?? null);

export const optionalEmailSchema = z
  .preprocess(emptyToUndefined, z.email().optional())
  .transform((value) => value ?? null);

export const slugSchema = z
  .string()
  .trim()
  .min(1, 'Required')
  .max(160)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and single hyphens');

export const isoDateTimeSchema = z.string().datetime({ offset: true });

export const mimeTypeSchema = z
  .string()
  .regex(
    /^[a-z0-9][a-z0-9!#$&^_.+-]{0,63}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,63}$/,
    'Expected a valid MIME type',
  );

export const storagePathSchema = z
  .string()
  .trim()
  .min(1, 'Required')
  .max(1024)
  .refine((value) => !value.includes('..'), 'Path traversal is not allowed')
  .refine((value) => !value.startsWith('/'), 'Path must be relative to the bucket root');
