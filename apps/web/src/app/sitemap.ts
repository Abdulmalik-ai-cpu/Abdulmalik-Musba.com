import type { MetadataRoute } from 'next';
import { buildSitemap } from '@/lib/crawl';
import { isSectionEnabled, loadSectionSwitches } from '@/lib/public-content';
import { loadContentSitemapRows, loadSeoRecords } from '@/lib/public-discovery';
import { siteOrigin } from '@/lib/seo';

/** Sitemap (§26). Rendered per request so a newly published record appears without a rebuild. */
export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [switches, content, seoRecords] = await Promise.all([
    loadSectionSwitches(),
    loadContentSitemapRows(),
    loadSeoRecords(),
  ]);

  return buildSitemap({
    origin: siteOrigin(),
    isEnabled: (section) => isSectionEnabled(switches, section),
    content,
    seoRecords,
  });
}
