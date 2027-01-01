import type { SeoRecord } from '@portfolio/domain';
import { describe, expect, it } from 'vitest';
import { buildRobots, buildSitemap, staticRoutes } from '@/lib/crawl';

const allEnabled = () => true;
const noneEnabled = () => false;

function seoRecord(overrides: Partial<SeoRecord>): SeoRecord {
  return {
    id: 'record',
    path: '/',
    title: null,
    description: null,
    ogTitle: null,
    ogDescription: null,
    ogMediaId: null,
    canonicalOverride: null,
    robotsPolicy: null,
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
    ...overrides,
  };
}

const NOW = '2025-01-01T00:00:00.000Z';

describe('sitemap (§26)', () => {
  it('offers every public route when all sections are on', () => {
    const urls = buildSitemap({
      origin: 'https://example.test',
      isEnabled: allEnabled,
      content: [],
      seoRecords: [],
    });

    const paths = urls.map((url) => url.url);
    expect(paths).toContain('https://example.test');
    expect(paths).toContain('https://example.test/writing');
    expect(paths).toContain('https://example.test/projects');
    expect(urls).toHaveLength(staticRoutes.length);
  });

  it('drops routes whose section is switched off', () => {
    const urls = buildSitemap({
      origin: null,
      isEnabled: noneEnabled,
      content: [],
      seoRecords: [],
    });

    expect(urls.map((url) => url.url)).toEqual(['/', '/about']);
  });

  it('drops detail URLs whose section is switched off', () => {
    const urls = buildSitemap({
      origin: null,
      isEnabled: (section) => section !== 'PROJECTS',
      content: [
        { path: '/projects/hidden', lastModified: NOW, priority: 0.7 },
        { path: '/pages/custom', lastModified: NOW, priority: 0.6 },
      ],
      seoRecords: [],
    });

    const paths = urls.map((url) => url.url);
    expect(paths).not.toContain('/projects/hidden');
    expect(paths).toContain('/pages/custom');
  });

  it('lists published detail URLs with their own last-modified date', () => {
    const urls = buildSitemap({
      origin: 'https://example.test',
      isEnabled: allEnabled,
      content: [
        { path: '/projects/graph', lastModified: '2024-06-01T00:00:00.000Z', priority: 0.7 },
      ],
      seoRecords: [],
    });

    const detail = urls.find((url) => url.url.endsWith('/projects/graph'));
    expect(detail).toMatchObject({
      lastModified: '2024-06-01T00:00:00.000Z',
      priority: 0.7,
    });
  });

  it('dates section pages from their newest record, not from the request', () => {
    const urls = buildSitemap({
      origin: null,
      isEnabled: allEnabled,
      content: [
        { path: '/projects/older', lastModified: '2024-02-01T00:00:00.000Z', priority: 0.7 },
        { path: '/projects/newer', lastModified: '2024-09-01T00:00:00.000Z', priority: 0.7 },
      ],
      seoRecords: [],
    });

    const section = urls.find((url) => url.url === '/projects');
    expect(section?.lastModified).toBe('2024-09-01T00:00:00.000Z');
  });

  it('omits last-modified on section pages when nothing is published', () => {
    const urls = buildSitemap({
      origin: null,
      isEnabled: allEnabled,
      content: [],
      seoRecords: [],
    });

    expect(urls.every((url) => url.lastModified === undefined)).toBe(true);
  });

  it('leaves out pages a portal record marks NOINDEX or canonicalises elsewhere', () => {
    const urls = buildSitemap({
      origin: null,
      isEnabled: allEnabled,
      content: [
        { path: '/writing/hidden', lastModified: NOW, priority: 0.7 },
        { path: '/research/moved', lastModified: NOW, priority: 0.7 },
      ],
      seoRecords: [
        seoRecord({ path: '/about', robotsPolicy: 'NOINDEX' }),
        seoRecord({ path: '/writing/hidden', robotsPolicy: 'NOINDEX' }),
        seoRecord({ path: '/research/moved', canonicalOverride: 'https://elsewhere.test/x' }),
        seoRecord({ path: '/skills', canonicalOverride: '   ' }),
      ],
    });

    const paths = urls.map((url) => url.url);
    expect(paths).not.toContain('/about');
    expect(paths).not.toContain('/writing/hidden');
    expect(paths).not.toContain('/research/moved');
    expect(paths).toContain('/writing');
    expect(paths).toContain('/skills');
  });

  it('stays relative when the deployment does not know its origin', () => {
    const urls = buildSitemap({
      origin: null,
      isEnabled: allEnabled,
      content: [],
      seoRecords: [],
    });

    for (const url of urls) expect(url.url.startsWith('/')).toBe(true);
  });
});

describe('robots.txt (§26, §89)', () => {
  it('allows crawling but refuses the portal, the API and search', () => {
    const policy = buildRobots({ origin: 'https://example.test', indexingEnabled: true });

    expect(policy.rules[0]).toMatchObject({
      userAgent: '*',
      disallow: ['/admin', '/admin/', '/preview', '/api/', '/search'],
    });
    expect(policy.sitemap).toBe('https://example.test/sitemap.xml');
    expect(policy.host).toBe('https://example.test');
  });

  it('refuses everything when the site switch says NOINDEX', () => {
    const policy = buildRobots({ origin: 'https://example.test', indexingEnabled: false });

    expect(policy.rules).toEqual([{ userAgent: '*', disallow: ['/'] }]);
    expect(policy.host).toBeUndefined();
  });

  it('omits the sitemap and host lines without an origin', () => {
    const policy = buildRobots({ origin: null, indexingEnabled: true });

    expect(policy.sitemap).toBeUndefined();
    expect(policy.host).toBeUndefined();
  });
});
