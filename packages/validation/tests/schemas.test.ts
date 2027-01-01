import { describe, expect, it } from 'vitest';
import {
  articleInputSchema,
  educationInputSchema,
  experienceInputSchema,
  externalLinkInputSchema,
  mediaAssetInputSchema,
  personInputSchema,
  publicationInputSchema,
  roleInputSchema,
  taxonomyTermInputSchema,
  timeAwareShape,
  visibilitySchema,
} from '../src';
import { z } from 'zod';

const timeAwareBase = {
  startDate: '2020-09-01',
  endDate: null,
  isCurrent: true,
  status: 'ONGOING' as const,
  displayOrder: 0,
  visibility: 'PUBLIC' as const,
  isFeatured: false,
  evidenceUrl: null,
};

describe('shared primitives', () => {
  it('accepts only known visibility values', () => {
    expect(visibilitySchema.safeParse('PUBLIC').success).toBe(true);
    expect(visibilitySchema.safeParse('public').success).toBe(false);
  });

  it('normalises empty optional strings to null', () => {
    const schema = z.object({ note: timeAwareShape.evidenceUrl });
    expect(schema.parse({ note: '' }).note).toBeNull();
  });
});

describe('personInputSchema', () => {
  it('requires a full name', () => {
    expect(personInputSchema.safeParse({ fullName: '   ' }).success).toBe(false);
  });

  it('accepts a minimal owner record without inventing optional fields', () => {
    const parsed = personInputSchema.parse({ fullName: 'Test Owner' });
    expect(parsed.fullName).toBe('Test Owner');
    expect(parsed.professionalTitle).toBeNull();
    expect(parsed.profileMediaId).toBeNull();
  });

  it('rejects a malformed email', () => {
    expect(
      personInputSchema.safeParse({ fullName: 'Test Owner', contactEmail: 'nope' }).success,
    ).toBe(false);
  });
});

describe('roleInputSchema', () => {
  const base = { title: 'Lecturer' };

  it('accepts a role with the record lifecycle defaults', () => {
    const parsed = roleInputSchema.parse({ ...base, ...timeAwareBase });
    expect(parsed.organizationId).toBeNull();
    expect(parsed.isCurrent).toBe(true);
  });

  it('requires a start date and a title', () => {
    expect(roleInputSchema.safeParse({ title: 'Lecturer' }).success).toBe(false);
    expect(
      roleInputSchema.safeParse({
        title: '  ',
        startDate: '2021-01-01',
        isCurrent: true,
        status: 'ONGOING',
      }).success,
    ).toBe(false);
  });

  it('rejects a role whose end date precedes its start', () => {
    const result = roleInputSchema.safeParse({
      ...base,
      startDate: '2023-01-01',
      endDate: '2020-01-01',
      isCurrent: false,
      status: 'COMPLETED',
    });
    expect(result.success).toBe(false);
  });
});

describe('experienceInputSchema', () => {
  const base = {
    organizationId: '00000000-0000-4000-8000-000000000001',
    ...timeAwareBase,
  };

  it('accepts a free-text title when no role is registered', () => {
    expect(experienceInputSchema.safeParse({ ...base, roleTitle: 'Engineer' }).success).toBe(true);
  });

  it('accepts a registered role without its own title', () => {
    expect(
      experienceInputSchema.safeParse({
        ...base,
        roleId: '00000000-0000-4000-8000-000000000002',
      }).success,
    ).toBe(true);
  });

  it('rejects a stint that has both or neither title source', () => {
    expect(
      experienceInputSchema.safeParse({
        ...base,
        roleTitle: 'Engineer',
        roleId: '00000000-0000-4000-8000-000000000002',
      }).success,
    ).toBe(false);
    expect(experienceInputSchema.safeParse(base).success).toBe(false);
  });
});

describe('educationInputSchema', () => {
  it('accepts a consistent record', () => {
    const result = educationInputSchema.safeParse({
      institutionId: '00000000-0000-4000-8000-000000000001',
      degreeName: 'BSc Testing',
      ...timeAwareBase,
    });

    expect(result.success).toBe(true);
  });

  it('rejects an end date before the start date', () => {
    const result = educationInputSchema.safeParse({
      institutionId: '00000000-0000-4000-8000-000000000001',
      degreeName: 'BSc Testing',
      ...timeAwareBase,
      startDate: '2023-01-01',
      endDate: '2020-01-01',
      isCurrent: false,
      status: 'COMPLETED',
    });

    expect(result.success).toBe(false);
  });

  it('rejects a current record with an end date', () => {
    const result = educationInputSchema.safeParse({
      institutionId: '00000000-0000-4000-8000-000000000001',
      degreeName: 'BSc Testing',
      ...timeAwareBase,
      endDate: '2024-01-01',
    });

    expect(result.success).toBe(false);
  });

  it('requires a start date', () => {
    const result = educationInputSchema.safeParse({
      institutionId: '00000000-0000-4000-8000-000000000001',
      degreeName: 'BSc Testing',
      ...timeAwareBase,
      startDate: null,
    });

    expect(result.success).toBe(false);
  });
});

describe('publicationInputSchema', () => {
  it('rejects a slug that is not URL-safe', () => {
    const result = publicationInputSchema.safeParse({
      title: 'A paper',
      slug: 'A Paper',
      startDate: '2024-01-01',
      isCurrent: false,
      status: 'COMPLETED',
    });

    expect(result.success).toBe(false);
  });

  it('accepts a closed publication with keywords', () => {
    const result = publicationInputSchema.safeParse({
      title: 'A paper',
      slug: 'a-paper',
      startDate: '2024-01-01',
      isCurrent: false,
      status: 'COMPLETED',
      keywords: ['testing'],
    });

    expect(result.success).toBe(true);
  });
});

describe('articleInputSchema', () => {
  const article = {
    title: 'Why structure matters',
    slug: 'why-structure-matters',
    contentMd: 'Body',
  };

  it('accepts an article with a body', () => {
    expect(articleInputSchema.safeParse(article).success).toBe(true);
  });

  it('accepts an empty article as a draft', () => {
    expect(articleInputSchema.safeParse({ title: 'Draft', slug: 'draft' }).success).toBe(true);
  });

  it('does not read a publishing state from the form', () => {
    // Publishing is an action with its own permission, not an editable field (§12, §13).
    const parsed = articleInputSchema.parse({
      ...article,
      status: 'PUBLISHED',
      publishState: 'PUBLISHED',
    });
    expect(parsed).not.toHaveProperty('status');
    expect(parsed).not.toHaveProperty('publishState');
  });
});

describe('link ownership (§19, §39)', () => {
  it('requires exactly one owner for an external link', () => {
    expect(
      externalLinkInputSchema.safeParse({
        url: 'https://example.test/repo',
        projectId: '00000000-0000-4000-8000-000000000001',
      }).success,
    ).toBe(true);

    expect(externalLinkInputSchema.safeParse({ url: 'https://example.test/repo' }).success).toBe(
      false,
    );

    expect(
      externalLinkInputSchema.safeParse({
        url: 'https://example.test/repo',
        projectId: '00000000-0000-4000-8000-000000000001',
        publicationId: '00000000-0000-4000-8000-000000000002',
      }).success,
    ).toBe(false);
  });
});

describe('mediaAssetInputSchema', () => {
  const asset = {
    storageBucket: 'media',
    storagePath: 'profile/portrait.png',
    fileName: 'portrait.png',
    mimeType: 'image/png',
    byteSize: 1024,
  };

  it('accepts a valid asset', () => {
    expect(mediaAssetInputSchema.safeParse(asset).success).toBe(true);
  });

  it('rejects path traversal and non-positive sizes', () => {
    expect(
      mediaAssetInputSchema.safeParse({ ...asset, storagePath: '../secret.png' }).success,
    ).toBe(false);
    expect(mediaAssetInputSchema.safeParse({ ...asset, byteSize: 0 }).success).toBe(false);
  });

  it('rejects a malformed MIME type', () => {
    expect(mediaAssetInputSchema.safeParse({ ...asset, mimeType: 'png' }).success).toBe(false);
  });
});

describe('taxonomyTermInputSchema', () => {
  it('accepts a tag with the schema defaults applied', () => {
    const parsed = taxonomyTermInputSchema.parse({
      kind: 'TAG',
      name: 'Retrieval',
      slug: 'retrieval',
    });

    expect(parsed).toMatchObject({ displayOrder: 0, isFeatured: false, parentId: null });
  });

  it('rejects a term without a vocabulary', () => {
    expect(
      taxonomyTermInputSchema.safeParse({ name: 'Retrieval', slug: 'retrieval' }).success,
    ).toBe(false);
  });

  it('rejects a null display order so clients must leave the key out', () => {
    const payload = { kind: 'TAG', name: 'Retrieval', slug: 'retrieval', displayOrder: null };

    expect(taxonomyTermInputSchema.safeParse(payload).success).toBe(false);
  });

  it('rejects a slug that is not lower case and hyphenated', () => {
    const payload = { kind: 'TAG', name: 'Machine Learning', slug: 'Machine Learning' };

    expect(taxonomyTermInputSchema.safeParse(payload).success).toBe(false);
  });
});
