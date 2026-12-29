import type { MetadataRoute } from 'next';
import { siteOrigin } from '@/lib/public-seo';
import { loadPublicShell } from '@/lib/public-site';

export const dynamic = 'force-dynamic';

/**
 * Robots configuration (§26, §89). The admin area, its previews and every API route are excluded
 * unconditionally; the site-wide NOINDEX switch (or maintenance mode) excludes the public site too.
 */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const origin = siteOrigin();
  const shell = await loadPublicShell();

  const allowIndexing = shell.robotsPolicy === 'INDEX' && !shell.maintenance.enabled;

  return {
    rules: allowIndexing
      ? [
          {
            userAgent: '*',
            allow: '/',
            disallow: ['/admin', '/api/', '/preview'],
          },
        ]
      : [{ userAgent: '*', disallow: '/' }],
    sitemap: `${origin}/sitemap.xml`,
    host: origin,
  };
}
