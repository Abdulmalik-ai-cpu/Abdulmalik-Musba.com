import { describe, expect, it } from 'vitest';
import {
  contentListQuerySchema,
  mediaListQuerySchema,
  navigationItemInputSchema,
  pageInputSchema,
  pageSectionInputSchema,
  publishActionSchema,
  redirectInputSchema,
  sectionSettingListSchema,
  siteSettingInputSchema,
} from '../src/cms';

const uuid = '11111111-1111-4111-8111-111111111111';

describe('navigation validation (§109)', () => {
  it('accepts an internal path', () => {
    const result = navigationItemInputSchema.safeParse({
      menu: 'PRIMARY',
      label: 'About',
      destination: '/about',
    });
    expect(result.success).toBe(true);
  });

  it('accepts an external item only when it says it is external', () => {
    expect(
      navigationItemInputSchema.safeParse({
        label: 'ORCID',
        destination: 'https://orcid.org/0000-0000',
        isExternal: true,
      }).success,
    ).toBe(true);

    expect(
      navigationItemInputSchema.safeParse({
        label: 'ORCID',
        destination: 'https://orcid.org/0000-0000',
      }).success,
    ).toBe(false);
  });

  it('rejects an unsafe scheme and a javascript URL', () => {
    for (const destination of [
      'javascript:alert(1)',
      'data:text/html,hi',
      'https://ok.test\\evil',
    ]) {
      expect(
        navigationItemInputSchema.safeParse({ label: 'X', destination, isExternal: true }).success,
      ).toBe(false);
    }
  });

  it('rejects a blank label', () => {
    expect(
      navigationItemInputSchema.safeParse({ label: '   ', destination: '/about' }).success,
    ).toBe(false);
  });
});

describe('permanent link validation (§51)', () => {
  it('accepts a site path or an http(s) destination', () => {
    for (const toPath of ['/writing/new-name', 'https://example.test/paper']) {
      expect(redirectInputSchema.safeParse({ fromPath: '/articles/old', toPath }).success).toBe(
        true,
      );
    }
  });

  it('rejects protocol-relative, backslash and script destinations', () => {
    for (const toPath of [
      '//evil.test',
      '/\\evil.test',
      'javascript:alert(1)',
      '/%5cevil.test',
      '/%2f%2fevil.test',
    ]) {
      expect(redirectInputSchema.safeParse({ fromPath: '/articles/old', toPath }).success).toBe(
        false,
      );
    }
  });
});

describe('page and section validation (§108)', () => {
  it('requires a well-formed slug', () => {
    expect(pageInputSchema.safeParse({ title: 'Home', slug: 'Home Page' }).success).toBe(false);
    expect(pageInputSchema.safeParse({ title: 'Home', slug: 'home' }).success).toBe(true);
  });

  it('bounds the number of items a section may show', () => {
    expect(pageSectionInputSchema.safeParse({ kind: 'SKILLS', limitCount: 0 }).success).toBe(false);
    expect(pageSectionInputSchema.safeParse({ kind: 'SKILLS', limitCount: 25 }).success).toBe(
      false,
    );
    expect(pageSectionInputSchema.safeParse({ kind: 'SKILLS', limitCount: 6 }).success).toBe(true);
  });
});

describe('settings validation (§22, §107)', () => {
  it('accepts only a hex accent colour', () => {
    expect(siteSettingInputSchema.safeParse({ themeAccent: '#780AFA' }).success).toBe(true);
    expect(siteSettingInputSchema.safeParse({ themeAccent: 'purple' }).success).toBe(false);
    expect(siteSettingInputSchema.safeParse({ themeAccent: '#78FA' }).success).toBe(false);
  });

  it('defaults robots to indexing and maintenance to off', () => {
    const parsed = siteSettingInputSchema.parse({});
    expect(parsed.robotsPolicy).toBe('INDEX');
    expect(parsed.maintenanceMode).toBe(false);
    expect(parsed.themeAccent).toBeNull();
  });

  it('rejects an unknown section name', () => {
    expect(
      sectionSettingListSchema.safeParse({
        sections: [{ section: 'EVERYTHING', isEnabled: true, displayOrder: 1 }],
      }).success,
    ).toBe(false);
  });
});

describe('publishing and listing queries', () => {
  it('accepts the six lifecycle actions an owner can take', () => {
    for (const action of ['publish', 'unpublish', 'archive', 'restore', 'review', 'draft']) {
      expect(publishActionSchema.safeParse({ action }).success).toBe(true);
    }
    expect(
      publishActionSchema.safeParse({
        action: 'schedule',
        scheduledFor: new Date(Date.now() + 3_600_000).toISOString(),
      }).success,
    ).toBe(true);
    expect(publishActionSchema.safeParse({ action: 'delete' }).success).toBe(false);
  });

  it('rejects an unknown publish state filter', () => {
    expect(contentListQuerySchema.safeParse({ publishState: 'LIVE' }).success).toBe(false);
    expect(contentListQuerySchema.safeParse({ publishState: 'SCHEDULED' }).success).toBe(true);
  });

  it('caps the media page size so a query cannot ask for everything', () => {
    expect(mediaListQuerySchema.safeParse({ pageSize: 500 }).success).toBe(false);
    expect(mediaListQuerySchema.safeParse({ pageSize: 24 }).success).toBe(true);
    expect(mediaListQuerySchema.safeParse({ mediaId: uuid }).success).toBe(true);
  });
});
