import type { EntityUi, FieldDescriptor } from './registry';

export type FieldValues = Record<string, unknown>;

/** Date columns come back as ISO strings; a date input needs the calendar day only. */
function normaliseInitial(field: FieldDescriptor, value: unknown): unknown {
  if (value === null || value === undefined) {
    return field.type === 'tags' || field.type === 'multi-ref'
      ? []
      : field.type === 'boolean'
        ? false
        : '';
  }
  if (field.type === 'date') return String(value).slice(0, 10);
  if (field.type === 'tags' || field.type === 'multi-ref') {
    return Array.isArray(value) ? value : [];
  }
  if (field.type === 'number') return String(value);
  return value;
}

export function initialValues(ui: EntityUi, record?: FieldValues): FieldValues {
  const values: FieldValues = {};
  for (const field of ui.fields) {
    values[field.name] = normaliseInitial(field, record?.[field.name]);
  }
  return values;
}

/**
 * Turns form values into an API payload. Empty text becomes null on an edit (so a cleared field
 * really clears) and is omitted on creation, where the schema's own default is the right answer.
 */
export function toPayload(
  ui: EntityUi,
  values: FieldValues,
  touched: Set<string>,
  isUpdate: boolean,
): FieldValues {
  const payload: FieldValues = {};

  for (const field of ui.fields) {
    const raw = values[field.name];
    const isEmpty =
      raw === '' || raw === null || raw === undefined || (Array.isArray(raw) && raw.length === 0);

    if (!touched.has(field.name) && isEmpty) continue;
    if (!touched.has(field.name) && field.type === 'boolean' && raw === false) continue;

    if (field.type === 'boolean') {
      payload[field.name] = Boolean(raw);
    } else if (field.type === 'number') {
      // An emptied number must leave the key out: the schemas express "unset" as `default(0)`,
      // which undefined satisfies and an explicit null does not.
      if (isEmpty) continue;
      const numeric = Number(raw);
      if (!Number.isFinite(numeric)) continue;
      payload[field.name] = numeric;
    } else if (field.type === 'tags') {
      payload[field.name] = Array.isArray(raw)
        ? raw
        : String(raw ?? '')
            .split(',')
            .map((v) => v.trim())
            .filter(Boolean);
    } else if (field.type === 'multi-ref') {
      payload[field.name] = Array.isArray(raw) ? raw : [];
    } else if (isEmpty) {
      payload[field.name] = isUpdate ? null : undefined;
    } else {
      payload[field.name] = raw;
    }
  }

  for (const [key, value] of Object.entries(payload)) {
    if (value === undefined) delete payload[key];
  }

  return payload;
}

/** A slug suggestion from a title, so the owner rarely types one by hand. */
export function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 120);
}
