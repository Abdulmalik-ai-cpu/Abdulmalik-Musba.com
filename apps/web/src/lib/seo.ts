import 'server-only';

import { getServerEnv } from '@portfolio/config';
import { getDefaultPool, getSeoRecord } from '@portfolio/database';
import type { SeoRecord } from '@portfolio/domain';
import type { Metadata } from 'next';
import { cache } from 'react';
import { publicMediaUrl } from '@/lib/media';
import { loadPublicShell } from '@/lib/public-site';

/**
 * One metadata pipeline for every public page (§26, §89, §90).
 *
 * Order of authority: an SEO record written in the portal, then the page's own values, then the
 * site settings. Indexing is the strictest of the three: a page that asks for NOINDEX, or a site
 * switched to NOINDEX, wins over any record.
 */

export function siteOrigin(): string | null {
  const env = getServerEnv();
  const url = env.NEXT_PUBLIC_SITE_URL;
  return url ? url.replace(/\/+$/, '') : null;
}

/** Absolute when the deployment knows its origin, relative otherwise. Never invents a host. */
export function absoluteUrl(path: string): string {
  const origin = siteOrigin();
  if (/^https?:\/\//.test(path)) return path;
  const withSlash = path.startsWith('/') ? path : `/${path}`;
  return origin ? `${origin}${withSlash}` : withSlash;
}

export const loadSeoRecord = cache(async (path: string): Promise<SeoRecord | null> => {
  try {
    return await getSeoRecord(getDefaultPool(), path);
  } catch (error) {
    console.error('[seo] seo record unavailable', error);
    return null;
  }
});

export interface PageMetadataInput {
  /** The page's canonical path, e.g. `/projects/graph-search`. */
  path: string;
  title?: string | null;
  description?: string | null;
  imageUrl?: string | null;
  type?: 'website' | 'article' | 'profile' | 'book';
  publishedTime?: string | null;
  modifiedTime?: string | null;
  /** Set by pages that must never be indexed, such as search results. */
  noindex?: boolean;
}

export async function pageMetadata(input: PageMetadataInput): Promise<Metadata> {
  const [shell, record] = await Promise.all([loadPublicShell(), loadSeoRecord(input.path)]);

  const title = record?.title ?? input.title ?? undefined;
  const description =
    record?.description ?? input.description ?? shell.description ?? shell.tagline ?? undefined;
  const image = record?.ogMediaId
    ? publicMediaUrl(record.ogMediaId)
    : (input.imageUrl ?? (shell.shareMediaId ? publicMediaUrl(shell.shareMediaId) : null));

  const canonical = record?.canonicalOverride ?? absoluteUrl(input.path);
  const index =
    !input.noindex && record?.robotsPolicy !== 'NOINDEX' && shell.robotsPolicy === 'INDEX';

  return {
    title,
    description,
    alternates: { canonical },
    robots: { index, follow: index },
    openGraph: {
      type: input.type ?? 'website',
      siteName: shell.siteName,
      title: record?.ogTitle ?? title,
      description: record?.ogDescription ?? description,
      url: canonical,
      images: image ? [{ url: image }] : undefined,
      publishedTime: input.publishedTime ?? undefined,
      modifiedTime: input.modifiedTime ?? undefined,
    },
    twitter: {
      card: image ? 'summary_large_image' : 'summary',
      title: record?.ogTitle ?? title,
      description: record?.ogDescription ?? description,
      images: image ? [image] : undefined,
    },
  };
}
