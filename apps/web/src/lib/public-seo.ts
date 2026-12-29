import 'server-only';

import { getServerEnv } from '@portfolio/config';
import { publicMediaUrl } from '@/lib/media';
import { loadPublicShell } from '@/lib/public-site';
import { buildPageMetadata, type PageSeoInput, type SeoContext } from '@/lib/seo';
import type { Metadata } from 'next';

/** The absolute origin used by structured data and the sitemap. */
export function siteOrigin(): string {
  return (getServerEnv().NEXT_PUBLIC_SITE_URL ?? 'http://localhost:12000').replace(/\/+$/, '');
}

export function absoluteUrl(path: string): string {
  return new URL(path, siteOrigin()).toString();
}

/** The site-wide half of every page's metadata, read from the settings the owner controls. */
export async function loadSeoContext(): Promise<SeoContext> {
  const shell = await loadPublicShell();

  return {
    siteName: shell.siteName,
    description: shell.description,
    tagline: shell.tagline,
    shareImageUrl: shell.shareMediaId ? publicMediaUrl(shell.shareMediaId) : null,
    robotsPolicy: shell.robotsPolicy,
    maintenance: shell.maintenance.enabled,
  };
}

/** Metadata for a page that does not override the site-wide settings beyond its own fields. */
export async function pageMetadata(input: Omit<PageSeoInput, 'site'>): Promise<Metadata> {
  return buildPageMetadata({ ...input, site: await loadSeoContext() });
}
