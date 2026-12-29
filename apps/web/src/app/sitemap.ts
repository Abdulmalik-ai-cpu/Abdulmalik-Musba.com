import type { MetadataRoute } from 'next';
import { buildSitemap } from '@/lib/crawl';
import { isSectionEnabled, loadSectionSwitches } from '@/lib/public-content';
import { loadContentSitemapRows, loadSeoRecords } from '@/lib/public-discovery';
import { loadPublicShell } from '@/lib/public-site';
import { siteOrigin } from '@/lib/seo';

/** Sitemap (§26). Rendered per request so a newly published record appears without a rebuild. */
export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [shell, switches, content, seoRecords] = await Promise.all([
    loadPublicShell(),
    loadSectionSwitches(),
    loadContentSitemapRows(),
    loadSeoRecords(),
  ]);

  // robots.txt refuses everything under the same switch; offering URLs would contradict it.
  if (shell.robotsPolicy !== 'INDEX') return [];

  return buildSitemap({
    origin: siteOrigin(),
    isEnabled: (section) => isSectionEnabled(switches, section),
    content,
    seoRecords,
  });
}
