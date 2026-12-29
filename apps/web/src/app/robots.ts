import type { MetadataRoute } from 'next';
import { buildRobots } from '@/lib/crawl';
import { loadPublicShell } from '@/lib/public-site';
import { siteOrigin } from '@/lib/seo';

/** robots.txt (§26, §89). The site-wide indexing switch decides whether anything may be crawled. */
export const dynamic = 'force-dynamic';

export default async function robots(): Promise<MetadataRoute.Robots> {
  const shell = await loadPublicShell();

  return buildRobots({
    origin: siteOrigin(),
    indexingEnabled: shell.robotsPolicy === 'INDEX',
  });
}
