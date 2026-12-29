import type { CanonicalIdentity, Publication } from '@portfolio/domain';
import { describe, expect, it } from 'vitest';
import { buildPageMetadata, DEFAULT_SITE_DESCRIPTION, type SeoContext } from '@/lib/seo';
import { personSchema, publicationSchema, webSiteSchema } from '@/lib/structured-data';

const site: SeoContext = {
  siteName: 'Test Portfolio',
  description: 'Site description',
  tagline: 'Site tagline',
  shareImageUrl: '/api/v1/media/share',
  robotsPolicy: 'INDEX',
  maintenance: false,
};

describe('page metadata (§26, §90)', () => {
  it('builds title, description, canonical, Open Graph and Twitter data', () => {
    const metadata = buildPageMetadata({
      site,
      title: 'Projects',
      description: 'Public projects',
      path: '/projects',
    });

    expect(metadata.title).toBe('Projects');
    expect(metadata.description).toBe('Public projects');
    expect(metadata.alternates?.canonical).toBe('/projects');
    expect(metadata.robots).toEqual({ index: true, follow: true });
    expect(metadata.openGraph).toMatchObject({
      type: 'website',
      title: 'Projects',
      description: 'Public projects',
      url: '/projects',
      siteName: 'Test Portfolio',
      images: [{ url: '/api/v1/media/share' }],
    });
    expect(metadata.twitter).toMatchObject({
      card: 'summary_large_image',
      title: 'Projects',
      description: 'Public projects',
      images: ['/api/v1/media/share'],
    });
  });

  it('uses a record title, record NOINDEX and article dates', () => {
    const metadata = buildPageMetadata({
      site,
      title: 'Article headline',
      description: 'Article summary',
      path: '/writing/article-headline',
      type: 'article',
      publishedTime: '2026-01-02T00:00:00.000Z',
      modifiedTime: '2026-01-03T00:00:00.000Z',
      imageUrl: '/api/v1/media/cover',
      robotsPolicy: 'NOINDEX',
    });

    expect(metadata.robots).toEqual({ index: false, follow: false });
    expect(metadata.openGraph).toMatchObject({
      type: 'article',
      publishedTime: '2026-01-02T00:00:00.000Z',
      modifiedTime: '2026-01-03T00:00:00.000Z',
      images: [{ url: '/api/v1/media/cover' }],
    });
  });

  it('cannot be indexed while the site is NOINDEX or in maintenance', () => {
    const noIndex = buildPageMetadata({
      site: { ...site, robotsPolicy: 'NOINDEX' },
      title: 'Page',
      path: '/page',
    });
    const maintenance = buildPageMetadata({
      site: { ...site, maintenance: true },
      title: 'Page',
      path: '/page',
    });

    expect(noIndex.robots).toEqual({ index: false, follow: false });
    expect(maintenance.robots).toEqual({ index: false, follow: false });
  });

  it('falls back from the page description to the site description and then to a neutral one', () => {
    expect(
      buildPageMetadata({ site, title: 'Page', path: '/page' }).description,
    ).toBe('Site description');
    expect(
      buildPageMetadata({
        site: { ...site, description: null },
        title: 'Page',
        path: '/page',
      }).description,
    ).toBe('Site tagline');
    expect(
      buildPageMetadata({
        site: { ...site, description: null, tagline: null },
        title: 'Page',
        path: '/page',
      }).description,
    ).toBe(DEFAULT_SITE_DESCRIPTION);
  });
});

describe('structured data (§26)', () => {
  it('publishes WebSite with the search action', () => {
    expect(webSiteSchema({ siteName: 'Test', origin: 'https://example.test', searchPath: '/search' }))
      .toMatchObject({
        '@type': 'WebSite',
        url: 'https://example.test',
        potentialAction: {
          target: 'https://example.test/search?q={search_term_string}',
        },
      });
  });

  it('omits unknown person facts and includes only known profiles', () => {
    const identity = {
      person: {
        displayName: 'Test Owner',
        fullName: 'Test Owner',
        professionalTitle: null,
        shortIntro: null,
        contactEmail: null,
        profileMedia: null,
      },
      externalProfiles: [{ url: 'https://github.com/example' }],
      languages: [],
    } as unknown as CanonicalIdentity;

    expect(personSchema(identity, 'https://example.test')).toMatchObject({
      '@type': 'Person',
      name: 'Test Owner',
      url: 'https://example.test',
      sameAs: ['https://github.com/example'],
    });
    expect(personSchema(identity, 'https://example.test')).not.toHaveProperty('jobTitle');
  });

  it('uses publication identifiers and authors when they exist', () => {
    const publication = {
      title: 'Paper',
      seoTitle: 'Search paper',
      seoDescription: null,
      abstract: 'Abstract',
      slug: 'paper',
      startDate: '2025-01-01',
      updatedAt: '2025-02-01T00:00:00.000Z',
      doi: '10.1000/example',
      externalUrl: null,
      authors: ['A. Author'],
      venue: 'Journal',
    } as unknown as Publication;

    const schema = publicationSchema({
      publication,
      origin: 'https://example.test',
      siteName: 'Test',
    });

    expect(schema).toMatchObject({
      '@type': 'ScholarlyArticle',
      headline: 'Search paper',
      identifier: '10.1000/example',
      sameAs: 'https://doi.org/10.1000/example',
      author: [{ '@type': 'Person', name: 'A. Author' }],
    });
  });
});
