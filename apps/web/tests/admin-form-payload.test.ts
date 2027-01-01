import { describe, expect, it } from 'vitest';
import { taxonomyTermInputSchema } from '@portfolio/validation';
import { initialValues, toPayload } from '@/lib/admin/fields';
import { entityUi } from '@/lib/admin/registry';

/**
 * The entity form builds a payload in `toPayload` and then validates it with the entity's own
 * schema, before any request is made. These tests pin that hand-off for the Tag (taxonomy term)
 * screen: a payload the schema rejects never reaches the API and the owner only sees the generic
 * "The form has errors. Nothing was saved." notice.
 */
const ui = entityUi.taxonomy_term;

function payloadFor(
  filled: Record<string, unknown>,
  touched: string[],
  isUpdate = false,
): Record<string, unknown> {
  return toPayload(ui, { ...initialValues(ui), ...filled }, new Set(touched), isUpdate);
}

describe('taxonomy term form payload', () => {
  it('accepts a new tag and lets the schema defaults fill the untouched fields', () => {
    const payload = payloadFor({ kind: 'TAG', name: 'Retrieval', slug: 'retrieval' }, [
      'kind',
      'name',
      'slug',
    ]);

    const parsed = taxonomyTermInputSchema.safeParse(payload);
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data).toMatchObject({
      kind: 'TAG',
      name: 'Retrieval',
      slug: 'retrieval',
      displayOrder: 0,
      isFeatured: false,
      parentId: null,
    });
  });

  it('leaves a display order that was typed and then cleared out of the payload', () => {
    const payload = payloadFor(
      { kind: 'TAG', name: 'Retrieval', slug: 'retrieval', displayOrder: '' },
      ['kind', 'name', 'slug', 'displayOrder'],
    );

    expect(payload).not.toHaveProperty('displayOrder');
    expect(taxonomyTermInputSchema.safeParse(payload).success).toBe(true);
  });

  it('sends an entered display order as a number', () => {
    const payload = payloadFor(
      { kind: 'TAG', name: 'Retrieval', slug: 'retrieval', displayOrder: '5' },
      ['kind', 'name', 'slug', 'displayOrder'],
    );

    expect(payload.displayOrder).toBe(5);
    expect(taxonomyTermInputSchema.safeParse(payload).success).toBe(true);
  });

  it('ignores a non-numeric entry instead of sending NaN', () => {
    const payload = payloadFor(
      { kind: 'TAG', name: 'Retrieval', slug: 'retrieval', displayOrder: 'abc' },
      ['kind', 'name', 'slug', 'displayOrder'],
    );

    expect(payload).not.toHaveProperty('displayOrder');
    expect(taxonomyTermInputSchema.safeParse(payload).success).toBe(true);
  });

  it('keeps the stored number on an edit when the field is cleared', () => {
    const payload = payloadFor(
      { kind: 'TAG', name: 'Retrieval', slug: 'retrieval', displayOrder: '' },
      ['displayOrder'],
      true,
    );

    expect(payload).not.toHaveProperty('displayOrder');
  });

  it('still blocks a term with no vocabulary chosen', () => {
    const payload = payloadFor({ name: 'Retrieval', slug: 'retrieval' }, ['name', 'slug']);

    expect(payload).not.toHaveProperty('kind');
    expect(taxonomyTermInputSchema.safeParse(payload).success).toBe(false);
  });

  it('marks the vocabulary as required so the form says so', () => {
    const kind = ui.fields.find((field) => field.name === 'kind');
    expect(kind?.required).toBe(true);
  });

  it('rejects an explicit null display order, which is why the payload omits it', () => {
    const payload = {
      kind: 'TAG',
      name: 'Retrieval',
      slug: 'retrieval',
      displayOrder: null,
    };

    expect(taxonomyTermInputSchema.safeParse(payload).success).toBe(false);
  });
});
