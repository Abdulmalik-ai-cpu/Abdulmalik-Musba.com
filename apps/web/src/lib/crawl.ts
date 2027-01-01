import type { SeoRecord, SiteSection } from '@portfolio/domain';

/**
 * Crawler policy (§26, §89). Pure builders so the rules can be tested without a server: which
 * URLs are offered in the sitemap, and what robots.txt tells every agent.
 */

export interface StaticRoute {
  path: string;
  priority: number;
  changeFrequency: 'daily' | 'weekly' | 'monthly' | 'yearly';
  section: SiteSection | null;
}

export const staticRoutes: readonly StaticRoute[] = [
  { path: '/', priority: 1, changeFrequency: 'monthly', section: null },
  { path: '/about', priority: 0.9, changeFrequency: 'monthly', section: null },
  { path: '/projects', priority: 0.8, changeFrequency: 'weekly', section: 'PROJECTS' },
  { path: '/research', priority: 0.8, changeFrequency: 'weekly', section: 'RESEARCH' },
  { path: '/publications', priority: 0.7, changeFrequency: 'monthly', section: 'PUBLICATIONS' },
  { path: '/writing', priority: 0.7, changeFrequency: 'weekly', section: 'ARTICLES' },
  { path: '/skills', priority: 0.6, changeFrequency: 'monthly', section: 'SKILLS' },
  { path: '/experience', priority: 0.6, changeFrequency: 'monthly', section: 'EXPERIENCE' },
  { path: '/education', priority: 0.6, changeFrequency: 'yearly', section: 'EDUCATION' },
  { path: '/achievements', priority: 0.6, changeFrequency: 'monthly', section: 'ACHIEVEMENTS' },
  { path: '/timeline', priority: 0.5, changeFrequency: 'monthly', section: 'TIMELINE' },
  { path: '/contact', priority: 0.5, changeFrequency: 'yearly', section: 'CONTACT' },
];

export interface SitemapUrl {
  url: string;
  lastModified?: string;
  changeFrequency?: StaticRoute['changeFrequency'];
  priority?: number;
}

export interface BuildSitemapInput {
  origin: string | null;
  isEnabled: (section: SiteSection) => boolean;
  content: readonly { path: string; lastModified: string; priority: number }[];
  seoRecords: readonly SeoRecord[];
}

/**
 * A URL is offered only when it is reachable and may be indexed. A page that a portal record
 * marks NOINDEX, or that canonicals elsewhere, is left out: listing it would contradict the page.
 */
export function buildSitemap(input: BuildSitemapInput): SitemapUrl[] {
  const overrides = new Map(input.seoRecords.map((record) => [record.path, record]));
  const absolute = (path: string) =>
    input.origin ? `${input.origin}${path === '/' ? '' : path}` : path;

  const allowed = (path: string) => {
    const record = overrides.get(path);
    return !record || (record.robotsPolicy !== 'NOINDEX' && !record.canonicalOverride?.trim());
  };

  const sectionForPath = (path: string): SiteSection | null => {
    const route = staticRoutes.find(
      (candidate) =>
        candidate.section && (path === candidate.path || path.startsWith(`${candidate.path}/`)),
    );
    return route?.section ?? null;
  };

  // A section page changes when its newest record does; claiming "just now" on every crawl
  // would tell search engines the whole site changed on every request.
  const newestContent = input.content.reduce(
    (newest, row) => (row.lastModified > newest ? row.lastModified : newest),
    '',
  );

  const urls: SitemapUrl[] = [];

  for (const route of staticRoutes) {
    if (route.section && !input.isEnabled(route.section)) continue;
    if (!allowed(route.path)) continue;
    urls.push({
      url: absolute(route.path),
      lastModified: newestContent || undefined,
      changeFrequency: route.changeFrequency,
      priority: route.priority,
    });
  }

  for (const row of input.content) {
    const section = sectionForPath(row.path);
    if (section && !input.isEnabled(section)) continue;
    if (!allowed(row.path)) continue;
    urls.push({
      url: absolute(row.path),
      lastModified: row.lastModified,
      changeFrequency: 'monthly',
      priority: row.priority,
    });
  }

  return urls;
}

export interface RobotsPolicy {
  rules: { userAgent: string; allow?: string[]; disallow?: string[] }[];
  sitemap?: string;
  host?: string;
}

/**
 * Paths that must never be crawled (§89): the portal, its previews, the API and search result
 * pages. When the site itself is switched to NOINDEX, everything is refused — that switch is the
 * owner saying "not yet".
 */
export function buildRobots(input: {
  origin: string | null;
  indexingEnabled: boolean;
}): RobotsPolicy {
  const privatePaths = ['/admin', '/admin/', '/preview', '/api/', '/search'];

  if (!input.indexingEnabled) {
    return {
      rules: [{ userAgent: '*', disallow: ['/'] }],
      sitemap: input.origin ? `${input.origin}/sitemap.xml` : undefined,
    };
  }

  return {
    rules: [{ userAgent: '*', allow: ['/'], disallow: privatePaths }],
    sitemap: input.origin ? `${input.origin}/sitemap.xml` : undefined,
    host: input.origin ?? undefined,
  };
}
