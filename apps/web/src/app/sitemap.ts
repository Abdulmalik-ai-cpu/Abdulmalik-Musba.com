import type { SiteSection } from '@portfolio/domain';
import type { MetadataRoute } from 'next';
import { isSectionEnabled, loadSectionSwitches, loadSitemapEntries } from '@/lib/public-content';
import { loadPageByKind } from '@/lib/public-page';
import { siteOrigin } from '@/lib/public-seo';
import { loadPublicShell } from '@/lib/public-site';

export const dynamic = 'force-dynamic';

/** The listing route for each public section; a switched-off section is not advertised (§107). */
const SECTION_ROUTES: Array<{ section: SiteSection; path: string }> = [
  { section: 'PROJECTS', path: '/projects' },
  { section: 'RESEARCH', path: '/research' },
  { section: 'PUBLICATIONS', path: '/publications' },
  { section: 'ARTICLES', path: '/writing' },
  { section: 'SKILLS', path: '/skills' },
  { section: 'EDUCATION', path: '/education' },
  { section: 'EXPERIENCE', path: '/experience' },
  { section: 'ACHIEVEMENTS', path: '/achievements' },
  { section: 'TIMELINE', path: '/timeline' },
  { section: 'CONTACT', path: '/contact' },
  { section: 'SEARCH', path: '/search' },
];

/**
 * The sitemap is generated from the same gates as the pages (§26): listing routes only while their
 * section is enabled, detail routes only for published public records. Admin and preview routes are
 * never candidates.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = siteOrigin();
  const [shell, switches, entries, homePage, aboutPage] = await Promise.all([
    loadPublicShell(),
    loadSectionSwitches(),
    loadSitemapEntries(),
    loadPageByKind('HOME').catch(() => null),
    loadPageByKind('ABOUT').catch(() => null),
  ]);
  // A site that asks not to be indexed advertises no URLs either (§89).
  if (shell.robotsPolicy !== 'INDEX' || shell.maintenance.enabled) return [];
  const now = new Date();

  // Listing pages have no single modification time; omitting lastmod is more honest than "now".
  const staticEntries: MetadataRoute.Sitemap = [
    ...(homePage?.page.robotsPolicy === 'NOINDEX'
      ? []
      : [{ url: `${origin}/`, changeFrequency: 'weekly' as const, priority: 1 }]),
    ...(aboutPage?.page.robotsPolicy === 'NOINDEX'
      ? []
      : [{ url: `${origin}/about`, changeFrequency: 'monthly' as const, priority: 0.8 }]),
    ...SECTION_ROUTES.filter(({ section }) => isSectionEnabled(switches, section)).map(
      ({ path }) => ({
        url: `${origin}${path}`,
        changeFrequency: 'weekly' as const,
        priority: 0.7,
      }),
    ),
  ];

  if (entries.status !== 'ready') return staticEntries;

  const detailEntries: MetadataRoute.Sitemap = entries.data.map((entry) => ({
    url: `${origin}${entry.url}`,
    lastModified: entry.updatedAt ? new Date(entry.updatedAt) : now,
    changeFrequency: 'monthly',
    priority: 0.6,
  }));

  // An ABOUT page row also produces `/about`; the static entry wins so each URL appears once.
  const byUrl = new Map(staticEntries.map((entry) => [entry.url, entry]));
  for (const entry of detailEntries) {
    if (!byUrl.has(entry.url)) byUrl.set(entry.url, entry);
  }
  return [...byUrl.values()];
}
